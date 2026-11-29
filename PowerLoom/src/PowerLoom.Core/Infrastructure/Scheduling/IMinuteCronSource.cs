namespace PowerLoom.Infrastructure.Scheduling;

// A cron source whose messages name the tick they are for (an event's key, a task's date): the ticker hands it its own tick minute, so
// the message and the due check agree on it. Read elsewhere (the status page), it answers for the clock's current minute.
public interface IMinuteCronSource : ICronSource
{
    Task<IReadOnlyList<CronEntry>> EntriesAtAsync(DateTimeOffset minute, CancellationToken cancellation);
}
