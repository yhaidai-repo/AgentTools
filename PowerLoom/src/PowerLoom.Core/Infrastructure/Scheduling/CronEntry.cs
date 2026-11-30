namespace PowerLoom.Infrastructure.Scheduling;

// One cron line: on every minute `Cron` matches, `Message` is published. `Key` names it in logs and dashboards. `TimeZone` (an IANA
// id) is the zone the cron is read in; left out, it is UTC. `CatchUpFrom` marks a line that must not be lost while PowerLoom is off at
// its minute (a daily job on a PC that sleeps at night): an occurrence at or after it that was never published runs once at the next
// tick (CronCatchUp). Left out, the line runs only at its exact minute. `Vault` names the vault the line works for (null: PowerLoom-wide), so the status page shows it only there.
public sealed record CronEntry(string Key, string Cron, object Message, string? TimeZone = null, DateTimeOffset? CatchUpFrom = null, string? Vault = null);
