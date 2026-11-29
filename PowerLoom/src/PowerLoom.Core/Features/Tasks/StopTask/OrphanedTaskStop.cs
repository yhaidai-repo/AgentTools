using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Tasks.StopTask;

// Stop on an agent task in progress that no run works on (FR-140): it is blocked for a person, who can then edit or Re-run it.
// Its run saga goes with it, or the dispatcher would skip the Re-run until the saga timed out. A start still waiting for the
// runner is cancelled that way on purpose, and the reason says so.
public static class OrphanedTaskStop
{
    public const string NoRunReason = "stopped: no run was active";
    public const string QueuedStartReason = "stopped before the runner started it";
    public const string Actor = "human";

    private const string DeleteSagaSql = $$"""
        DELETE FROM {{WolverineTables.Schema}}.{{WolverineTables.AgentRunSagaTable}} WHERE id = {0}
        RETURNING (body->>'AcceptedAt') IS NULL AS "Value"
        """;

    // Null when the task isn't an agent task in progress: nothing is written then.
    public static async Task<LocalItem?> BlockAsync(PowerLoomDbContext db, string taskId, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var task = await TaskLocks.LockAsync(db, taskId, cancellation);

        if (task is not { Status: ItemStatus.InProgress } || !TaskRerun.IsAgentTask(task))
        {
            return null;
        }

        var reason = await DeleteSagaAsync(db, taskId, cancellation);

        await TaskEnding.BlockAsync(db, task, reason, Actor, null, cancellation);
        await EndOpenRunsAsync(db, taskId, reason, cancellation);
        await transaction.CommitAsync(cancellation);

        return task;
    }

    // The reason the stop gives: a saga the runner never accepted held a queued start.
    private static async Task<string> DeleteSagaAsync(PowerLoomDbContext db, string taskId, CancellationToken cancellation)
    {
        var deletedWasQueued = await db.Database.SqlQueryRaw<bool>(DeleteSagaSql, taskId).ToListAsync(cancellation);

        return deletedWasQueued is [true] ? QueuedStartReason : NoRunReason;
    }

    private static Task<int> EndOpenRunsAsync(PowerLoomDbContext db, string taskId, string reason, CancellationToken cancellation)
    {
        return db.AgentRuns.Where(run => run.ItemId == taskId && run.EndedAt == null)
            .ExecuteUpdateAsync(set => set.SetProperty(run => run.Outcome, RunOutcome.Aborted).SetProperty(run => run.Error, reason).SetProperty(run => run.EndedAt, DateTime.UtcNow), cancellation);
    }
}
