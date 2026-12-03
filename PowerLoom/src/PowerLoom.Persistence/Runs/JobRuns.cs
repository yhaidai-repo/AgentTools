using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Persistence.Runs;

// Jobs record their runs in `agent_run` too (the ADO sync, the pull request check): no agent's, so the agent run lists
// and counts leave them out. `input`: what the job ran for (the vault of a pull request check).
public static class JobRuns
{
    public static async Task<long> StartAsync(PowerLoomDbContext db, string stage, CancellationToken cancellation, string? input = null)
    {
        var run = new AgentRun { Stage = stage, Input = input };

        db.AgentRuns.Add(run);
        await db.SaveChangesAsync(cancellation);

        return run.Id;
    }

    // A cancelled job must still be recorded as ended, or the deploy waits on its run forever: no token of the job reaches here.
    public static async Task FinishAsync(PowerLoomDbContext db, long runId, RunOutcome outcome, string? error)
    {
        var run = await db.AgentRuns.FindAsync([runId], CancellationToken.None) ?? throw new InvalidOperationException($"run {runId} isn't in PowerLoom");

        run.Outcome = outcome;
        run.Error = error;
        run.EndedAt = DateTime.UtcNow;

        await db.SaveChangesAsync(CancellationToken.None);
    }
}
