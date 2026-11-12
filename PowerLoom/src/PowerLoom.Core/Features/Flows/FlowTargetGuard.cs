using Microsoft.EntityFrameworkCore;
using Npgsql;
using PowerLoom.Contracts;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Configurations;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Flows;

// User rule 2026-11-12: a PBI has one active flow execution at a time, across all flows, and so does a task target; a task on a PBI
// counts for that PBI. Waiting for an approval or a person is active. The partial unique indexes (FlowExecutionIndexes) are the
// guarantee when two starts race; the check only names the holder.
public sealed class FlowTargetGuard(PowerLoomDbContext db)
{
    private const string Savepoint = "flow_target_guard";
    private const string UniqueViolation = "23505";

    // `activate` writes the execution as active (adds it, or sets it back to running). Null when the execution holds its target now.
    public async Task<FlowTargetRefusal?> HoldAsync(FlowExecution execution, Func<Task<Problem?>> activate, CancellationToken cancellation)
    {
        var holder = await HolderAsync(execution, cancellation);

        if (holder is not null)
            return Busy(holder, execution);

        return await ActivateAsync(execution, activate, cancellation);
    }

    // The savepoint keeps the caller's transaction usable after the index refuses the write, so the winner can be read and named.
    private async Task<FlowTargetRefusal?> ActivateAsync(FlowExecution execution, Func<Task<Problem?>> activate, CancellationToken cancellation)
    {
        var transaction = db.Database.CurrentTransaction ?? throw new InvalidOperationException("A flow execution takes its target inside a transaction.");

        await transaction.CreateSavepointAsync(Savepoint, cancellation);

        try
        {
            var problem = await activate();

            return problem is null ? null : FlowTargetRefusal.Other(problem);
        }
        catch (Exception error) when (IsActiveIndexConflict(error))
        {
            await transaction.RollbackToSavepointAsync(Savepoint, cancellation);

            return await RaceRefusalAsync(execution, cancellation);
        }
    }

    // The winner may already have ended; the target was still busy when the index refused.
    private async Task<FlowTargetRefusal> RaceRefusalAsync(FlowExecution execution, CancellationToken cancellation)
    {
        var holder = await HolderAsync(execution, cancellation);

        return holder is null ? new FlowTargetRefusal(Problem.Conflict("Another flow execution took the same target at the same moment; look again."), true, null) : Busy(holder, execution);
    }

    private Task<ActiveFlowExecution?> HolderAsync(FlowExecution execution, CancellationToken cancellation)
    {
        var pbiId = execution.TargetPbiId;
        var itemId = execution.TargetItemId;

        return db.FlowExecutions.AsNoTracking()
            .Where(row => row.Id != execution.Id && !FlowStatuses.Finished.Contains(row.Status))
            .Where(row => (pbiId != null && row.TargetPbiId == pbiId) || (itemId != null && row.TargetItemId == itemId))
            .OrderBy(row => row.StartedAt)
            .ThenBy(row => row.Id)
            .Select(row => new ActiveFlowExecution(row.Id, row.Flow.Name, row.TargetPbiId, row.TargetItemId))
            .FirstOrDefaultAsync(cancellation);
    }

    private static FlowTargetRefusal Busy(ActiveFlowExecution holder, FlowExecution execution)
    {
        var (target, kind) = IsSameTask(holder, execution) ? ($"task {holder.TargetItemId}", "a task") : ($"PBI {holder.TargetPbiId}", "a PBI");
        var problem = Problem.Conflict($"{holder.Id} (flow \"{holder.FlowName}\") is still active on {target}: {kind} has one active flow execution at a time, across all flows. Let {holder.Id} finish or cancel it, then start again.");

        return new FlowTargetRefusal(problem, true, holder.Id);
    }

    private static bool IsSameTask(ActiveFlowExecution holder, FlowExecution execution) => holder.TargetItemId is not null && holder.TargetItemId == execution.TargetItemId;

    // EF wraps the database's refusal of a save (DbUpdateException); a raw update throws it as it is.
    private static bool IsActiveIndexConflict(Exception error)
    {
        var postgres = error as PostgresException ?? error.InnerException as PostgresException;

        return postgres is { SqlState: UniqueViolation } && FlowExecutionIndexes.Names.Contains(postgres.ConstraintName);
    }
}
