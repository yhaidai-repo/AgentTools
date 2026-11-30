using PowerLoom.Features.Status.Models;
using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.Features.Status.Probes;

// The cron lines that are caught up when missed (cleanup, a daily agent, task schedules) with the occurrence each last published.
public sealed class ScheduledJobsProbe(CronEntryReader entries, ScheduleFireStore fires)
{
    public async Task<List<ScheduledJob>> ReadAsync(string? vault, CancellationToken cancellation)
    {
        var catchUp = (await entries.ReadForVaultAsync(vault, cancellation)).Where(entry => entry.CatchUpFrom is not null).ToList();
        var fired = await fires.LastFiredAsync(cancellation);

        return catchUp.Select(entry => new ScheduledJob(entry.Key, entry.Cron, entry.TimeZone, fired.TryGetValue(entry.Key, out var at) ? at : null)).ToList();
    }
}
