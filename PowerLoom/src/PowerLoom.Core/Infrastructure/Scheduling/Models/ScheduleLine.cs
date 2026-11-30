namespace PowerLoom.Infrastructure.Scheduling.Models;

// One saved schedule of a user's work (a flow's, a task schedule's), whichever store keeps it: the cron and the zone it is read in, when
// it was saved, and the occurrence that last started its work (null: never).
public sealed record ScheduleLine(string Key, string Cron, string? TimeZone, DateTimeOffset SavedAt, DateTimeOffset? LastOccurrence);
