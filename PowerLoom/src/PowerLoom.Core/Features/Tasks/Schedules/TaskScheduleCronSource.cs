using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Vaults.WorkHours;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Infrastructure.Scheduling.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Tasks.Schedules;

// Every enabled task schedule, read fresh on every tick with only what the tick needs (its cron, the zone its vault works in, which is the
// zone the cron is read in, and when it was saved); a disabled one only creates tasks on "Create now". The same rule as the flows' schedules (ScheduledWork):
// the latest occurrence not yet run and not from before the schedule was saved makes the task once, so a time missed while PowerLoom was
// off is caught up. CreateScheduledTaskHandler records the occurrence and skips it while the schedule's previous task still waits.
public sealed class TaskScheduleCronSource(IServiceScopeFactory scopes, HostTimeZone host) : IMinuteCronSource
{
    // What the status page lists: each schedule's own cron and its vault's zone, marked as one that is caught up when missed.
    public async Task<IReadOnlyList<CronEntry>> EntriesAsync(CancellationToken cancellation)
    {
        var schedules = await EnabledSchedulesAsync(cancellation);

        return schedules.Select(schedule => new CronEntry(schedule.Line.Key, schedule.Line.Cron, new CreateScheduledTask(schedule.Id), schedule.Line.TimeZone, schedule.Line.SavedAt, schedule.Vault)).ToList();
    }

    // What the ticker publishes: only the schedules with an occurrence to run now, as lines that are due on every minute.
    public async Task<IReadOnlyList<CronEntry>> EntriesAtAsync(DateTimeOffset minute, CancellationToken cancellation)
    {
        var schedules = await EnabledSchedulesAsync(cancellation);

        return schedules.Select(schedule => ScheduledWork.DueEntry(schedule.Line, minute, occurrence => new CreateScheduledTask(schedule.Id, occurrence))).OfType<CronEntry>().ToList();
    }

    private async Task<List<(int Id, string Vault, ScheduleLine Line)>> EnabledSchedulesAsync(CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var schedules = await db.TaskSchedules.AsNoTracking().Where(schedule => schedule.Enabled && db.Vaults.Any(vault => vault.Name == schedule.Vault && vault.RemovedAt == null)).Select(schedule => new { schedule.Id, schedule.Vault, schedule.Cron, schedule.UpdatedAt }).ToListAsync(cancellation);
        var zones = await VaultZones.ReadAsync(db, host, cancellation);
        var recorded = await scope.ServiceProvider.GetRequiredService<ScheduleFireStore>().LastFiredAsync(cancellation);

        return schedules.Select(schedule => (schedule.Id, schedule.Vault, LineOf(schedule.Id, schedule.Cron, VaultZones.ZoneOf(zones, schedule.Vault, host), schedule.UpdatedAt, recorded))).ToList();
    }

    private static ScheduleLine LineOf(int id, string cron, string timeZone, DateTime updatedAt, IReadOnlyDictionary<string, DateTimeOffset> recorded)
    {
        var key = ScheduleKeys.LineOf(id);

        return new ScheduleLine(key, cron, timeZone, new DateTimeOffset(DateTime.SpecifyKind(updatedAt, DateTimeKind.Utc)), recorded.TryGetValue(key, out var at) ? at : null);
    }
}
