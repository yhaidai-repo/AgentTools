using PowerLoom.Features.Status.Models;
using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.Features.Status.Probes;

// Every cron line the ticker would run, with its next minute.
public sealed class SchedulesStatusProbe(CronEntryReader entries)
{
    public async Task<List<ScheduleStatus>> ReadAsync(DateTimeOffset now, string? vault, CancellationToken cancellation)
    {
        var all = await entries.ReadForVaultAsync(vault, cancellation);

        return all.Select(entry => new ScheduleStatus(entry.Key, entry.Cron, entry.Message.GetType().Name, CronDue.NextAfter(entry.Cron, now, entry.TimeZone)))
            .OrderBy(entry => entry.NextDueAt ?? DateTimeOffset.MaxValue).ThenBy(entry => entry.Key).ToList();
    }
}
