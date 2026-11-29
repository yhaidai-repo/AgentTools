namespace PowerLoom.Infrastructure.Scheduling;

// One cron line: on every minute `Cron` matches, `Message` is published. `Key` names it in logs and dashboards. `TimeZone` (an IANA
// id) is the zone the cron is read in; left out, it is UTC.
public sealed record CronEntry(string Key, string Cron, object Message, string? TimeZone = null);
