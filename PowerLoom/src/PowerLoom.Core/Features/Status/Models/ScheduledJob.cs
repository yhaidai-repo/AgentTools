namespace PowerLoom.Features.Status.Models;

// A cron line that is caught up when missed (CronEntry.CatchUpFrom) and the occurrence it last published (null: never recorded yet).
public sealed record ScheduledJob(string Key, string Cron, string? TimeZone, DateTimeOffset? LastFiredAt);
