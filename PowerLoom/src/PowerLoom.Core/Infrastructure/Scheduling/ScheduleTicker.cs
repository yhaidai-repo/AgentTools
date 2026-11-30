using PowerLoom.Infrastructure.Scheduling.Models;
using Wolverine;

namespace PowerLoom.Infrastructure.Scheduling;

// The one scheduler: every minute, every source's due cron lines publish their message. Wolverine delivers; no cron
// lives in Wolverine, so the cron rows in the database are the only schedule.
public sealed class ScheduleTicker(IEnumerable<ICronSource> sources, IServiceScopeFactory scopes, ILogger<ScheduleTicker> logger) : BackgroundService
{
    // For the health check: a ticker silent for minutes means the schedules are not running.
    public DateTimeOffset? LastTickAt { get; private set; }

    public DateTimeOffset? StartedAt { get; private set; }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        StartedAt = DateTimeOffset.UtcNow;

        while (!stoppingToken.IsCancellationRequested)
        {
            var minute = await WaitForNextMinuteAsync(stoppingToken);

            await TickAsync(minute, stoppingToken);
        }
    }

    public async Task TickAsync(DateTimeOffset minute, CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();
        var bus = scope.ServiceProvider.GetRequiredService<IMessageBus>();
        var fires = scope.ServiceProvider.GetRequiredService<ScheduleFireStore>();
        var fired = await FiredOrNoneAsync(fires, cancellation);

        foreach (var source in sources)
            await PublishDueAsync(source, minute, new TickContext(bus, fires, fired), cancellation);

        LastTickAt = minute;
    }

    private async Task PublishDueAsync(ICronSource source, DateTimeOffset minute, TickContext tick, CancellationToken cancellation)
    {
        var entries = await EntriesOrNoneAsync(source, minute, cancellation);

        WarnAboutInvalidCrons(entries);

        var due = entries.Select(entry => (Entry: entry, Occurrence: CronCatchUp.OccurrenceToRun(entry, tick.Fired, minute))).Where(line => line.Occurrence is not null);

        foreach (var line in due)
            await PublishAsync(line.Entry, line.Occurrence!.Value, minute, tick, cancellation);
    }

    private async Task PublishAsync(CronEntry entry, DateTimeOffset occurrence, DateTimeOffset minute, TickContext tick, CancellationToken cancellation)
    {
        if (CronCatchUp.Applies(entry, tick.Fired) && !await TryRecordAsync(entry, occurrence, tick.Fires, cancellation))
            return;

        logger.LogInformation("schedule {Key}: {Message}{CatchUp}", entry.Key, entry.Message.GetType().Name, occurrence == minute ? "" : $" (catching up the run of {occurrence:u})");
        await tick.Bus.PublishAsync(entry.Message);
    }

    // The occurrence is recorded before its message goes out: a record that can't be written means no message, so the next tick tries
    // again instead of publishing the same occurrence every minute.
    private async Task<bool> TryRecordAsync(CronEntry entry, DateTimeOffset occurrence, ScheduleFireStore fires, CancellationToken cancellation)
    {
        try
        {
            await fires.RecordAsync(entry.Key, occurrence, cancellation);

            return true;
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            logger.LogError(error, "schedule {Key}: the run of {Occurrence:u} couldn't be recorded; it is tried again on the next tick", entry.Key, occurrence);

            return false;
        }
    }

    // Without the record of what ran, catch-up lines fall back to their exact minute (CronCatchUp) instead of repeating every minute.
    private async Task<IReadOnlyDictionary<string, DateTimeOffset>?> FiredOrNoneAsync(ScheduleFireStore fires, CancellationToken cancellation)
    {
        try
        {
            return await fires.LastFiredAsync(cancellation);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            logger.LogError(error, "schedule: the record of the last runs can't be read; catch-up is off for this tick");

            return null;
        }
    }

    // A source that fails (a table missing, a bad row) must not stop the other sources' schedules.
    private async Task<IReadOnlyList<CronEntry>> EntriesOrNoneAsync(ICronSource source, DateTimeOffset minute, CancellationToken cancellation)
    {
        try
        {
            return source is IMinuteCronSource timed ? await timed.EntriesAtAsync(minute, cancellation) : await source.EntriesAsync(cancellation);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            logger.LogError(error, "schedule source {Source} failed; its schedules skip this minute", source.GetType().Name);

            return [];
        }
    }

    private void WarnAboutInvalidCrons(IReadOnlyList<CronEntry> entries)
    {
        foreach (var entry in entries.Where(entry => !CronDue.IsValid(entry.Cron, entry.TimeZone)))
        {
            logger.LogWarning("schedule {Key}: invalid cron \"{Cron}\" or time zone \"{TimeZone}\", never due", entry.Key, entry.Cron, entry.TimeZone);
        }
    }

    private static async Task<DateTimeOffset> WaitForNextMinuteAsync(CancellationToken cancellation)
    {
        var next = CronDue.MinuteOf(DateTimeOffset.UtcNow).AddMinutes(1);

        await Task.Delay(next - DateTimeOffset.UtcNow, cancellation);

        return next;
    }
}
