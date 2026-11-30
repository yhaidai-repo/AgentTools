using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Tasks.Schedules;
using PowerLoom.Features.Tasks.Schedules.Models;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Vaults.Add;

// Every vault is reviewed on a schedule (user decision 2026-10-24: a fresh install reviews its vaults as this PC does):
// the schedule the Tasks page would save, every day at 21:00 in the vault's Work hours time zone, this PC's without one (user decisions
// 2026-11-30 and 2026-12-01; 06:00 UTC before; the vault-review agent picks the task up at 21:15, VaultReviewTime). The zone is the vault's
// at every tick, so the schedule follows a change of the Work hours. A vault that has one (a restored vault) keeps it; the
// VaultReviewEveningLocalTime and VaultReviewFollowsThisPcZone migrations moved the schedules made before.
public sealed class VaultReviewSchedule(PowerLoomDbContext db, TaskScheduling scheduling)
{
    private const string TaskType = "vault-review";
    private const string Name = "Vault review schedule";
    private const string Description = "Review the vault: decide each stale or unlinked note, fix invalid links, and close or keep each open WWW/KI/OQ record. Each candidate taken this run has a decision with its reasons; the summary lists what changed and what is left.";

    public async Task EnsureAsync(string vault, CancellationToken cancellation)
    {
        if (await HasOneAsync(vault, cancellation))
            return;

        var saved = await scheduling.SaveAsync(new ScheduleInput(null, Name, vault, VaultReviewTime.TaskCron, true, TaskType, Description, null, null), cancellation);

        if (!saved.Ok)
            throw new InvalidOperationException($"The vault review schedule of {vault} was refused: {saved.Problem!.Detail}");
    }

    private Task<bool> HasOneAsync(string vault, CancellationToken cancellation)
    {
        return db.TaskSchedules.AnyAsync(schedule => schedule.Vault == vault && schedule.TaskType == TaskType, cancellation);
    }
}
