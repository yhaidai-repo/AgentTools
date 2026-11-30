namespace PowerLoom.Infrastructure.Scheduling;

// The occurrence a cron line runs at a tick. A line without CatchUpFrom runs only at its exact minute. A line with it runs the latest
// occurrence since the last one published (and not before CatchUpFrom, nor older than MaxAge), so a daily job whose minute fell while
// PowerLoom was off runs once when it is back: the latest missed time runs once, never a burst, and a recorded occurrence never runs
// twice. Without a readable record of what was published (`fired` null) every line falls back to its exact minute.
public static class CronCatchUp
{
    // Far enough for a PC that was off over a long weekend, not for one that was off for months.
    public static readonly TimeSpan MaxAge = TimeSpan.FromDays(30);

    public static bool Applies(CronEntry entry, IReadOnlyDictionary<string, DateTimeOffset>? fired) => entry.CatchUpFrom is not null && fired is not null;

    public static DateTimeOffset? OccurrenceToRun(CronEntry entry, IReadOnlyDictionary<string, DateTimeOffset>? fired, DateTimeOffset minute)
    {
        if (!Applies(entry, fired))
        {
            return CronDue.IsDue(entry.Cron, minute, entry.TimeZone) ? minute : null;
        }

        return LatestOccurrenceOf(entry, fired!, minute);
    }

    // The latest occurrence up to the tick that is after the last recorded one, not before `notBefore` (when the schedule was saved) and not
    // older than MaxAge: a normal tick and a catch-up after downtime are the same path. The flow Schedule trigger uses it as well.
    public static DateTimeOffset? LatestOccurrence(string cron, string? timeZone, DateTimeOffset notBefore, DateTimeOffset? recorded, DateTimeOffset minute)
    {
        var limits = new List<DateTimeOffset> { notBefore, minute - MaxAge };

        if (recorded is not null)
        {
            limits.Add(recorded.Value.AddMinutes(1));
        }

        return CronDue.LatestBetween(cron, limits.Max(), minute, timeZone);
    }

    private static DateTimeOffset? LatestOccurrenceOf(CronEntry entry, IReadOnlyDictionary<string, DateTimeOffset> fired, DateTimeOffset minute)
    {
        DateTimeOffset? last = fired.TryGetValue(entry.Key, out var at) ? at : null;

        return LatestOccurrence(entry.Cron, entry.TimeZone, entry.CatchUpFrom!.Value, last, minute);
    }
}
