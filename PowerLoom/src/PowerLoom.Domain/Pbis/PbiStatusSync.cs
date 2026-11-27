using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Domain.Pbis;

// Recalculates a PBI's status from its tasks after a change (PowerLoom's syncPipelineStatus). Returns the new status, or
// null when it stayed. The tasks of a flow execution are not Management's pipeline (user decision 2026-11-11): they never move it. A bug
// also follows a legacy batch task of its parent that lists it (BugBatchTasks); the parent itself ignores that task, and a change of it
// recalculates the bugs it lists in one go (RecalculateBugsOfBatchesAsync).
public static class PbiStatusSync
{
    // Set by sync (new, stale, closed), by the user (prepare) or by a flow's end (done), never derived; development only by
    // its test stage (user decision 2026-10-21).
    private static readonly PipelineStatus[] Fixed = [PipelineStatus.New, PipelineStatus.Development, PipelineStatus.Done, PipelineStatus.Stale, PipelineStatus.Closed];

    private const string RecentBatches = "1 day";

    public static async Task<PipelineStatus?> RecalculateAsync(PowerLoomDbContext db, int adoId, string actor, CancellationToken cancellation)
    {
        var pbi = await db.WorkItems.SingleOrDefaultAsync(row => row.AdoId == adoId, cancellation);

        if (pbi is null)
            return null;

        var next = Derived(pbi, await ItemsOfAsync(db, pbi, cancellation));

        if (next is null)
            return null;

        PbiStatusChange.Set(db, pbi, pbi.PipelineStatus, next.Value, actor, null);
        await db.SaveChangesAsync(cancellation);

        return next;
    }

    // The bugs listed by the parent's legacy batch tasks that are open or changed lately, recalculated with two queries and one save;
    // the ids of those whose status changed (their notes show it). Only rows with `data.bugs` are read: nothing makes them any more.
    public static async Task<List<int>> RecalculateBugsOfBatchesAsync(PowerLoomDbContext db, int parentId, string actor, CancellationToken cancellation)
    {
        var batches = await db.LocalItems.FromSql($"""
            select * from local_item
            where pbi_id = {parentId} and kind = 'refinement' and data -> 'bugs' is not null
              and (status in ('open', 'in-progress', 'blocked') or updated_at > now() - {RecentBatches}::interval)
            """).AsNoTracking().ToListAsync(cancellation);
        var bugIds = batches.SelectMany(batch => BugBatchTasks.BugIdsOf(batch.Data)).Distinct().ToList();

        if (bugIds.Count == 0)
            return [];

        var bugs = await db.WorkItems.Where(item => bugIds.Contains(item.AdoId)).ToListAsync(cancellation);
        var own = (await FlowTasks.OutsideFlows(db).AsNoTracking().Where(item => item.PbiId != null && bugIds.Contains(item.PbiId.Value)).ToListAsync(cancellation)).ToLookup(item => item.PbiId!.Value);
        var changed = new List<int>();

        foreach (var bug in bugs)
            changed.AddRange(ChangeStatus(db, bug, [.. own[bug.AdoId], .. AsTasksOf(bug, batches)], actor));

        await db.SaveChangesAsync(cancellation);

        return changed;
    }

    private static List<int> ChangeStatus(PowerLoomDbContext db, WorkItem pbi, List<LocalItem> items, string actor)
    {
        var next = Derived(pbi, items);

        if (next is null)
            return [];

        PbiStatusChange.Set(db, pbi, pbi.PipelineStatus, next.Value, actor, null);

        return [pbi.AdoId];
    }

    // The status the items give the PBI, or null when it stays.
    private static PipelineStatus? Derived(WorkItem pbi, IReadOnlyList<LocalItem> items)
    {
        if (Fixed.Contains(pbi.PipelineStatus) && pbi.PipelineStatus != PipelineStatus.Development)
            return null;

        var next = pbi.PipelineStatus == PipelineStatus.Development ? PipelineStatusDerivation.DeriveTestStage(items) : PipelineStatusDerivation.Derive(items);

        return next == pbi.PipelineStatus ? null : next;
    }

    // Its own items outside flows, and for a bug the parent's legacy batch tasks that list it.
    private static async Task<List<LocalItem>> ItemsOfAsync(PowerLoomDbContext db, WorkItem pbi, CancellationToken cancellation)
    {
        var items = await FlowTasks.OutsideFlows(db).AsNoTracking().Where(item => item.PbiId == pbi.AdoId).ToListAsync(cancellation);

        if (pbi.ParentId is not { } parentId || !await db.Bugs.AnyAsync(bug => bug.WorkItemId == pbi.AdoId, cancellation))
            return items;

        var batches = await db.LocalItems.FromSql($"select * from local_item where pbi_id = {parentId} and kind = 'refinement' and data -> 'bugs' is not null").AsNoTracking().ToListAsync(cancellation);

        return [.. items, .. AsTasksOf(pbi, batches)];
    }

    private static IEnumerable<LocalItem> AsTasksOf(WorkItem bug, IEnumerable<LocalItem> batches)
    {
        return batches.Where(batch => BugBatchTasks.IsBatchOf(batch, bug.AdoId)).Select(BugBatchTasks.AsTaskOf);
    }
}
