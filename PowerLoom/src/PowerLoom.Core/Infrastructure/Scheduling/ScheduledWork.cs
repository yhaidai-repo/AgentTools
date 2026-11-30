using PowerLoom.Infrastructure.Scheduling.Models;

namespace PowerLoom.Infrastructure.Scheduling;

// The one rule for schedules of work a person saved (flows, task schedules), whichever store keeps them. At each tick the latest occurrence
// at or before it that is newer than the schedule's last one and not from before it was saved starts the work once: a normal tick and a
// catch-up after PowerLoom was off are the same path, several missed times run only the latest, a recorded occurrence never runs twice.
// The target's own handler records the occurrence, skips it while the schedule's previous work is still active, and starts the work.
public static class ScheduledWork
{
    private const string EveryMinute = "* * * * *";

    // What the ticker publishes: a line due on every minute, with the message for the occurrence; null when nothing is due.
    public static CronEntry? DueEntry(ScheduleLine line, DateTimeOffset minute, Func<DateTimeOffset, object> start)
    {
        var occurrence = DueOccurrence(line, minute);

        return occurrence is null ? null : new CronEntry(line.Key, EveryMinute, start(occurrence.Value));
    }

    public static DateTimeOffset? DueOccurrence(ScheduleLine line, DateTimeOffset minute)
    {
        return CronCatchUp.LatestOccurrence(line.Cron, line.TimeZone, line.SavedAt, line.LastOccurrence, minute);
    }
}
