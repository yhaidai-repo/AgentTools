using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.SyncTriggers;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Flows;

// The flows of active vaults whose trigger is Schedule, read fresh on every tick. For each one the latest occurrence of its cron (read in
// the time zone saved with it) at or before the ticker's tick minute raises a `schedule` trigger event, when it is newer than the flow's
// last recorded schedule event and not from before the schedule was saved: a normal tick and a catch-up after the API was down are the
// same path, so the latest missed time runs once, never a burst, and an occurrence already recorded never runs twice (the event's key is
// the flow and the occurrence's minute, claimed once). FlowTriggerRuns starts the run, or skips it while the flow's previous scheduled
// execution is active. The task's date and time are the occurrence's. A flow whose stored schedule can't be read is skipped and logged,
// not the whole source.
public sealed class FlowScheduleCronSource(IServiceScopeFactory scopes, TimeProvider clock, ILogger<FlowScheduleCronSource> logger) : IMinuteCronSource
{
    // Far enough for an API that was down over a long weekend, not for one that was off for months.
    private static readonly TimeSpan MaxCatchUp = TimeSpan.FromDays(30);

    private const string EveryMinute = "* * * * *";
    private const int TitleMax = 120;
    private const string DateFormat = "yyyy-MM-dd";
    private const string TimeFormat = "HH:mm";
    private const string MinuteFormat = "yyyyMMddHHmm";

    // What the status page lists: each flow's own cron and zone, with the event of the current minute.
    public async Task<IReadOnlyList<CronEntry>> EntriesAsync(CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();
        var flows = await ScheduledFlowsAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), cancellation);
        var minute = CronDue.MinuteOf(clock.GetUtcNow());

        return flows.Select(flow => ListedEntryOf(flow, minute)).OfType<CronEntry>().ToList();
    }

    // What the ticker publishes: only the flows with an occurrence to run now, as lines that are due on every minute.
    public async Task<IReadOnlyList<CronEntry>> EntriesAtAsync(DateTimeOffset minute, CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var flows = await ScheduledFlowsAsync(db, cancellation);
        var recorded = await LastRecordedOccurrencesAsync(db, flows.Select(flow => flow.Id).ToArray(), cancellation);

        return flows.Select(flow => FiringEntryOf(flow, recorded.GetValueOrDefault(flow.Id), minute)).OfType<CronEntry>().ToList();
    }

    private static Task<List<ScheduledFlow>> ScheduledFlowsAsync(PowerLoomDbContext db, CancellationToken cancellation)
    {
        return db.Flows.AsNoTracking()
            .Where(flow => flow.Trigger == FlowTriggers.Schedule && db.Vaults.Any(vault => vault.Name == flow.Vault && vault.RemovedAt == null))
            .OrderBy(flow => flow.Id)
            .Select(flow => new ScheduledFlow(flow.Id, flow.Vault, flow.Name, flow.Schedule, flow.UpdatedAt))
            .ToListAsync(cancellation);
    }

    // The occurrence minute of each flow's newest schedule event, from one query: its key is `<flow>:<minute>`, fixed width, so the
    // greatest key is the latest.
    private static async Task<Dictionary<string, DateTimeOffset>> LastRecordedOccurrencesAsync(PowerLoomDbContext db, string[] flowIds, CancellationToken cancellation)
    {
        var last = await db.Database.SqlQuery<LastScheduleEvent>($"""
            select f.id as "FlowId",
                (select max(e.subject_key) from flow_trigger_event e where e.vault = f.vault and e."trigger" = {FlowTriggers.Schedule} and e.subject_key like f.id || ':%') as "LastKey"
            from flow f
            where f.id = any({flowIds})
            """).ToListAsync(cancellation);

        return last.Select(row => (row.FlowId, Occurrence: OccurrenceOf(row.FlowId, row.LastKey))).Where(row => row.Occurrence is not null).ToDictionary(row => row.FlowId, row => row.Occurrence!.Value);
    }

    private static DateTimeOffset? OccurrenceOf(string flowId, string? key)
    {
        var minute = key?[(flowId.Length + 1)..];

        return DateTimeOffset.TryParseExact(minute, MinuteFormat, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var occurrence) ? occurrence : null;
    }

    private CronEntry? ListedEntryOf(ScheduledFlow flow, DateTimeOffset minute)
    {
        var schedule = ReadableScheduleOf(flow);

        return schedule is null ? null : new CronEntry(KeyOf(flow), schedule.Cron, EventOf(flow, schedule, minute), schedule.TimeZone);
    }

    private CronEntry? FiringEntryOf(ScheduledFlow flow, DateTimeOffset? recorded, DateTimeOffset minute)
    {
        var schedule = ReadableScheduleOf(flow);
        var occurrence = schedule is null ? null : LatestUnrecordedOccurrence(flow, schedule, recorded, minute);

        return occurrence is null ? null : new CronEntry(KeyOf(flow), EveryMinute, EventOf(flow, schedule!, occurrence.Value));
    }

    // The latest occurrence up to the tick that is after the last recorded one, not from before the schedule was saved and not older
    // than the catch-up limit.
    private static DateTimeOffset? LatestUnrecordedOccurrence(ScheduledFlow flow, FlowSchedule schedule, DateTimeOffset? recorded, DateTimeOffset minute)
    {
        var savedAt = FlowScheduleJson.SavedAtOf(flow.Schedule) ?? flow.UpdatedAt;
        var limits = new DateTimeOffset?[] { DateTime.SpecifyKind(savedAt, DateTimeKind.Utc), recorded?.AddMinutes(1), minute - MaxCatchUp };

        return CronDue.LatestBetween(schedule.Cron, limits.OfType<DateTimeOffset>().Max(), minute, schedule.TimeZone);
    }

    private static SyncTriggerRaised EventOf(ScheduledFlow flow, FlowSchedule schedule, DateTimeOffset occurrence)
    {
        var local = CronDue.LocalTimeOf(occurrence, schedule.TimeZone) ?? occurrence.UtcDateTime;
        var title = TitleOf(flow.Name, local, CronDue.FiresMoreThanOncePerDay(schedule.Cron, occurrence, schedule.TimeZone));
        var subject = $"{flow.Id}:{occurrence.ToString(MinuteFormat, CultureInfo.InvariantCulture)}";

        return new SyncTriggerRaised(flow.Vault, FlowTriggers.Schedule, subject, new SyncTriggerPayload(title, $"Scheduled run of the flow \"{flow.Name}\".", FlowId: flow.Id));
    }

    private static string KeyOf(ScheduledFlow flow) => $"flow-schedule:{flow.Id}";

    private FlowSchedule? ReadableScheduleOf(ScheduledFlow flow)
    {
        try
        {
            var schedule = FlowScheduleJson.Parse(flow.Schedule);

            return string.IsNullOrWhiteSpace(schedule?.Cron) ? Unreadable(flow) : schedule;
        }
        catch (JsonException error)
        {
            logger.LogWarning(error, "flow {Flow}: its schedule can't be read, so it doesn't run", flow.Id);

            return null;
        }
    }

    private FlowSchedule? Unreadable(ScheduledFlow flow)
    {
        logger.LogWarning("flow {Flow}: it has the Schedule trigger but no cron, so it doesn't run", flow.Id);

        return null;
    }

    // "<flow> <date>", and the time of day too for a schedule that fires more than once a day, so the day's tasks differ.
    private static string TitleOf(string name, DateTime local, bool withTime)
    {
        var when = local.ToString(DateFormat, CultureInfo.InvariantCulture);

        if (withTime)
        {
            when = $"{when} {local.ToString(TimeFormat, CultureInfo.InvariantCulture)}";
        }

        var title = $"{name} {when}";

        return title.Length <= TitleMax ? title : $"{name[..(TitleMax - when.Length - 1)]} {when}";
    }
}
