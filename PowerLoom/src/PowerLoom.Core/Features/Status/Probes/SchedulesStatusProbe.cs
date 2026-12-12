using PowerLoom.Features.Status.Models;
using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.Features.Status.Probes;

// Every cron line the ticker would run, with its next minute.
public sealed class SchedulesStatusProbe
{
    public List<ScheduleStatus> Read(DateTimeOffset now, IReadOnlyList<CronEntry> entries)
    {
        return entries.Select(entry => new ScheduleStatus(entry.Key, entry.Cron, entry.Message.GetType().Name, CronDue.NextAfter(entry.Cron, now, entry.TimeZone)))
            .OrderBy(entry => entry.NextDueAt ?? DateTimeOffset.MaxValue).ThenBy(entry => entry.Key).ToList();
    }
}
