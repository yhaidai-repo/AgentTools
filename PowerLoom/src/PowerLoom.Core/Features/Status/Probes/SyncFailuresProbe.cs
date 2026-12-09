using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Status.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.Status.Probes;

// The syncs failing right now, from the job runs (JobRuns; `input` is the vault): the failed runs after the last one that went through.
// A run that is still going or was aborted neither counts nor ends the streak. A removed vault or a switched-off integration has none.
public sealed class SyncFailuresProbe(PowerLoomDbContext db)
{
    private const int FailuresInARow = 2;

    public async Task<List<SyncFailureStreak>> ReadAsync(string[] stages, string? vault, CancellationToken cancellation)
    {
        var runs = db.AgentRuns.AsNoTracking().Where(run => stages.Contains(run.Stage) && run.Input != null && (vault == null || run.Input == vault));
        var streaks = runs
            .Where(run => run.Outcome == RunOutcome.Failed
                && !runs.Any(later => later.Stage == run.Stage && later.Input == run.Input && later.Id > run.Id && (later.Outcome == RunOutcome.Success || later.Outcome == RunOutcome.NoOp))
                && db.Vaults.Any(known => known.Name == run.Input && known.RemovedAt == null))
            .GroupBy(run => new { run.Stage, Vault = run.Input! })
            .Where(streak => streak.Count() >= FailuresInARow)
            .Select(streak => new { streak.Key.Stage, streak.Key.Vault, Since = streak.Min(run => run.StartedAt), LatestId = streak.Max(run => run.Id) });
        var rows = await streaks
            .Join(db.AgentRuns, streak => streak.LatestId, run => run.Id, (streak, run) => new { streak.Stage, streak.Vault, streak.Since, run.Error })
            .Join(db.Configs, streak => "vault:" + streak.Vault + ":" + VaultAdo.Key, config => config.Key, (streak, config) => new { streak.Stage, streak.Vault, streak.Since, streak.Error, Ado = config.Value })
            .OrderBy(row => row.Vault)
            .ThenBy(row => row.Stage)
            .ToListAsync(cancellation);

        return rows
            .Where(row => VaultAdo.IsActive(row.Ado))
            .Select(row => new SyncFailureStreak(row.Stage, row.Vault, DateTime.SpecifyKind(row.Since, DateTimeKind.Utc), row.Error))
            .ToList();
    }
}
