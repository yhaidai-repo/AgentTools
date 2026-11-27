using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Flows.Engine;

// What a Done execution leads to once nothing of it is open (user decision 2026-11-27): its target's PBI is done, and the person
// is asked the hours they spent. An execution can end Done with a follow-up for the person still open (FlowAdvancer's Auto
// case); then both wait for the close of its last open item. Runs in the advance's transaction.
public static class FlowCompletion
{
    private static readonly PipelineStatus[] Settled = [PipelineStatus.Done, PipelineStatus.Closed];

    public static async Task ApplyAsync(PowerLoomDbContext db, FlowExecution execution, int? pbiId, CancellationToken cancellation)
    {
        if (await HasOpenItemsAsync(db, execution.Id, cancellation))
            return;

        var pbi = pbiId is null ? null : await db.WorkItems.SingleOrDefaultAsync(row => row.AdoId == pbiId, cancellation);

        await MarkDoneAsync(db, pbi, cancellation);

        var title = pbi?.Title ?? await TargetTitleAsync(db, execution, cancellation);

        await TimeSpentQuestion.AskAsync(db, new TimeSpentSubject(title, execution.Vault, MarkerOf(execution, pbi?.AdoId)), cancellation);
    }

    // After the execution ended: only while its question was never asked, so a later change of an item doesn't mark a PBI a person
    // reopened as done again. True when this call completed it.
    public static async Task<bool> ApplyLateAsync(PowerLoomDbContext db, FlowExecution execution, int? pbiId, CancellationToken cancellation)
    {
        var marker = MarkerOf(execution, pbiId);

        if (await TimeSpentQuestion.IsAskedAsync(db, marker, cancellation))
            return false;

        await ApplyAsync(db, execution, pbiId, cancellation);

        return await TimeSpentQuestion.IsAskedAsync(db, marker, cancellation);
    }

    private static TimeSpentMarker MarkerOf(FlowExecution execution, int? pbiId) => new(execution.Id, pbiId, execution.ItemId);

    // The same items the engine settles the execution by: findings never hold it.
    private static Task<bool> HasOpenItemsAsync(PowerLoomDbContext db, string executionId, CancellationToken cancellation)
    {
        return db.LocalItems.AnyAsync(item => item.FlowExecutionId == executionId && item.Kind != ItemKinds.Finding && !FlowExecutionTasks.ClosedStatuses.Contains(item.Status), cancellation);
    }

    private static async Task MarkDoneAsync(PowerLoomDbContext db, WorkItem? pbi, CancellationToken cancellation)
    {
        if (pbi is null || Settled.Contains(pbi.PipelineStatus))
            return;

        PbiStatusChange.Set(db, pbi, pbi.PipelineStatus, PipelineStatus.Done, FlowAdvancer.Actor, null);
        await db.SaveChangesAsync(cancellation);
    }

    private static Task<string> TargetTitleAsync(PowerLoomDbContext db, FlowExecution execution, CancellationToken cancellation)
    {
        return db.LocalItems.AsNoTracking().Where(item => item.Id == execution.ItemId).Select(item => item.Title).SingleAsync(cancellation);
    }
}
