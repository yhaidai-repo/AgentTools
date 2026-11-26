using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Pbis.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Domain.Pbis;

// Bugs go out to the flows without the user (user decisions 2026-10-09, 2026-11-09, 2026-11-11): a bug that appeared (first seen, or
// reopened) and was not handed over at that appearance is published as an `ado.newBug` event, grouped by parent PBI, once per sync.
public static class Bugs
{
    public const string BatchKind = "batch";
    public const string ExecutionKind = "execution";
    public const string BeforeNesting = "before-nesting";
    public const string FixAllKind = "fix-all";

    // The bugs still to hand to their parents (all, or one parent's): not closed, and not handed over at the appearance they have.
    // A text edit changes nothing. A bug a flow execution handles (reported by one of its tasks), or one a pull request comment brought in
    // for the review's fix task (user decision 2026-11-24), is never listed.
    public static async Task<List<BugToPrepare>> ToPrepareAsync(PowerLoomDbContext db, int? parentId, CancellationToken cancellation)
    {
        return await db.Bugs.AsNoTracking()
            .Where(bug => bug.WorkItem.PipelineStatus != PipelineStatus.Closed && (parentId == null || bug.PbiId == parentId))
            .Where(bug => bug.HandledKind == null || (bug.HandledKind != ExecutionKind && bug.HandledKind != FixAllKind && bug.HandledAppearance < bug.Appearance))
            .OrderBy(bug => bug.PbiId).ThenBy(bug => bug.WorkItemId)
            .Select(bug => new BugToPrepare(bug.WorkItemId, bug.WorkItem.Vault, bug.PbiId, bug.WorkItem.Title, bug.WorkItem.DescriptionMd ?? "", bug.Appearance))
            .ToListAsync(cancellation);
    }

    // The bugs are handed over at the appearance that was read with them (`batch` names the event's key). Only a bug still eligible at
    // that appearance is marked, so a bug another report or sync handed over meanwhile is not taken twice; the count says how many were.
    public static Task<int> MarkHandedOverAsync(PowerLoomDbContext db, IReadOnlyCollection<BugToPrepare> bugs, string batch, CancellationToken cancellation)
    {
        var ids = bugs.Select(bug => bug.AdoId).ToArray();
        var appearances = bugs.Select(bug => bug.Appearance).ToArray();

        return db.Database.ExecuteSqlAsync($"""
            update bug
            set handled_kind = {BatchKind}, handled_batch = {batch}, handled_execution_id = null, handled_at = now(), handled_appearance = handed.appearance
            from unnest({ids}, {appearances}) as handed(id, appearance)
            where bug.work_item_id = handed.id
              and (bug.handled_kind is null or (bug.handled_kind <> {ExecutionKind} and bug.handled_appearance < handed.appearance))
            """, cancellation);
    }

    // A bug a flow execution found: the execution's, whatever appears later.
    public static Task MarkExecutionAsync(PowerLoomDbContext db, int bugId, string executionId, CancellationToken cancellation)
    {
        return db.Database.ExecuteSqlAsync($"""
            update bug
            set handled_kind = {ExecutionKind}, handled_batch = null, handled_execution_id = {executionId}, handled_at = now(), handled_appearance = appearance
            where work_item_id = {bugId}
            """, cancellation);
    }

    // A start over: the bugs the old execution found are the new execution's, so none is left with an execution that ended.
    public static Task MoveExecutionAsync(PowerLoomDbContext db, string fromExecutionId, string toExecutionId, CancellationToken cancellation)
    {
        return db.Bugs.Where(bug => bug.HandledExecutionId == fromExecutionId).ExecuteUpdateAsync(set => set.SetProperty(bug => bug.HandledExecutionId, toExecutionId), cancellation);
    }

    // The bug was reopened: it appears again. No row (the item is no bug) changes nothing.
    public static Task AppearAgainAsync(PowerLoomDbContext db, int workItemId, CancellationToken cancellation)
    {
        return db.Bugs.Where(bug => bug.WorkItemId == workItemId).ExecuteUpdateAsync(set => set.SetProperty(bug => bug.Appearance, bug => bug.Appearance + 1), cancellation);
    }

    private static void MarkHandedOver(Bug bug)
    {
        bug.HandledKind = BatchKind;
        bug.HandledBatch = BeforeNesting;
        bug.HandledAppearance = bug.Appearance;
        bug.HandledAt = DateTime.UtcNow;
    }

    private static void MarkForFixAll(Bug bug)
    {
        bug.HandledKind = FixAllKind;
        bug.HandledAppearance = bug.Appearance;
        bug.HandledAt = DateTime.UtcNow;
    }

    // Records a child work item as a bug of its parent, with the parent's status at that moment and what it is linked to when known.
    // A bug already recorded keeps its first record.
    public static async Task RecordAsync(PowerLoomDbContext db, int workItemId, int pbiId, BugSource source, string reportedBy, BugOrigin? origin, CancellationToken cancellation, bool alreadyHandedOver = false, bool forFixAll = false)
    {
        if (await db.Bugs.AnyAsync(bug => bug.WorkItemId == workItemId, cancellation))
            return;

        var parentStatus = await db.WorkItems.AsNoTracking().Where(row => row.AdoId == pbiId).Select(row => row.PipelineStatus).SingleAsync(cancellation);

        var bug = new Bug { WorkItemId = workItemId, PbiId = pbiId, Source = source, ReportedBy = reportedBy, FoundIn = parentStatus, ReportedTaskId = origin?.TaskId, ReportedRunId = origin?.RunId, PrId = origin?.PrId };

        if (alreadyHandedOver)
            MarkHandedOver(bug);

        if (forFixAll)
        {
            MarkForFixAll(bug);
        }

        db.Bugs.Add(bug);

        await db.SaveChangesAsync(cancellation);
    }
}
