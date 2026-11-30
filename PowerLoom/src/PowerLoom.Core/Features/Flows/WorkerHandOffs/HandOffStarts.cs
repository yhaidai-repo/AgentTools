using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Agents.RunOutputs;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.WorkerHandOffs.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Flows.WorkerHandOffs;

// A worker's hand-off to another node of an orchestrated flow is held as a question (user decision 2026-11-30; the runner's
// workerHandOffHold) instead of starting that node. Approving it, as the Coordinator on Auto or a person on Ask, writes the next node's
// task as the worker's run would have, through the item writer that places and numbers every task, with its hand-off row, and makes it a
// task of the flow's entry (which then waits for it) so the Coordinator reads its result. The close and the start are one transaction: an
// approval that starts nothing is refused whole and the question stays open. Rejecting or dismissing it writes nothing, and a hold
// still open when its execution ends is dismissed.
public static class HandOffStarts
{
    /// <summary>The key of the hand-off question's data that names the task its approval started.</summary>
    public const string StartedTaskKey = "startedTask";

    private const string EndedReason = "The flow execution ended before this hand-off was approved.";

    /// <summary>Closes the item with `close`, and when it is a hand-off answered Approve starts the next node's task in the same transaction (the caller's, or its own).</summary>
    public static async Task<Outcome<ItemStatus>> CloseAndStartAsync(PowerLoomDbContext db, LocalItem item, Func<Task<Outcome<ItemStatus>>> close, CancellationToken cancellation)
    {
        if (!WorkerHandOffMarks.IsHandOff(item))
            return await close();

        await using var own = db.Database.CurrentTransaction is null ? await db.Database.BeginTransactionAsync(cancellation) : null;

        var closed = await close();

        if (!closed.Ok)
            return closed;

        var started = IsApproval(item, closed.Value) ? await StartAsync(db, item, cancellation) : Outcome<string>.Success("");

        if (!started.Ok)
            return Outcome<ItemStatus>.Failure(started.Problem);

        if (own is not null)
            await own.CommitAsync(cancellation);

        return closed;
    }

    /// <summary>Dismisses the execution's hand-off questions that are still open: nobody can approve what its execution no longer runs.</summary>
    public static async Task DismissHeldAsync(PowerLoomDbContext db, string executionId, string actor, CancellationToken cancellation)
    {
        var held = await db.LocalItems
            .FromSql($"select * from local_item where flow_execution_id = {executionId} and assignee = 'human' and status in ('open', 'in-progress') and data->'workerHandOff' is not null")
            .ToListAsync(cancellation);

        foreach (var item in held)
        {
            item.Resolution = EndedReason;
            await ItemStatusChange.SetAsync(db, item, ItemStatus.Dismissed, actor, null, cancellation);
        }
    }

    private static bool IsApproval(LocalItem item, ItemStatus status) => status == ItemStatus.Answered && WorkerHandOffMarks.IsApproved(item);

    private static async Task<Outcome<string>> StartAsync(PowerLoomDbContext db, LocalItem item, CancellationToken cancellation)
    {
        var mark = WorkerHandOffMarks.MarkOf(item);
        var problem = mark is null ? Unreadable(item) : await ProblemOfAsync(db, item, mark, cancellation);

        if (problem is not null)
            return Outcome<string>.Failure(problem);

        var definition = await RunningDefinitionAsync(db, mark!.ExecutionId, cancellation);
        var graph = FlowGraph.Of(FlowJson.Parse(definition!));
        var spec = OutputPayloads.Read<ItemSpec>(mark.Item, "worker hand-off");

        if (!spec.Ok || spec.Value!.Flow?.NodeKey != FlowTaskData.KeyOf(mark.ExecutionId, mark.ToNodeId) || !graph.HandOffsFrom(mark.FromNodeId).Any(permission => permission.Node.Id == mark.ToNodeId))
            return Outcome<string>.Failure(Unstartable(item, "its package no longer fits the flow's edges"));

        return Outcome<string>.Success(await WriteAsync(db, item, mark, spec.Value!, graph, cancellation));
    }

    // Why the approved hand-off can't start anything, from what is stored: nothing is trusted from the question's text alone.
    private static async Task<Problem?> ProblemOfAsync(PowerLoomDbContext db, LocalItem item, WorkerHandOffMark mark, CancellationToken cancellation)
    {
        if (mark.ExecutionId != item.FlowExecutionId || !await RunBelongsAsync(db, mark, cancellation))
            return Unstartable(item, "it names an execution or run that isn't its own");

        return await RunningDefinitionAsync(db, mark.ExecutionId, cancellation) is null ? Unstartable(item, "its flow execution has ended") : null;
    }

    private static Task<bool> RunBelongsAsync(PowerLoomDbContext db, WorkerHandOffMark mark, CancellationToken cancellation)
    {
        return db.AgentRuns.AsNoTracking().AnyAsync(run => run.Id == mark.RunId && db.LocalItems.Any(task => task.Id == run.ItemId && task.FlowExecutionId == mark.ExecutionId), cancellation);
    }

    private static async Task<string> WriteAsync(PowerLoomDbContext db, LocalItem item, WorkerHandOffMark mark, ItemSpec spec, FlowGraph graph, CancellationToken cancellation)
    {
        var entryTask = await EntryTaskIdAsync(db, mark.ExecutionId, graph, cancellation);
        var (id, _) = await ItemWriter.WriteAsync(new OutputContext(mark.RunId, db), spec with { ParentId = entryTask ?? spec.ParentId }, cancellation);

        if (entryTask is not null)
            await MakeEntryWaitAsync(db, entryTask, id!, cancellation);

        item.Data = ItemDataEdits.With(item.Data, StartedTaskKey, id!);
        await db.SaveChangesAsync(cancellation);

        return id!;
    }

    // The entry waits for the task it now has, as it does for any worker task it called, so it isn't woken just to find it still running.
    private static async Task MakeEntryWaitAsync(PowerLoomDbContext db, string entryTaskId, string startedId, CancellationToken cancellation)
    {
        var entry = await db.LocalItems.SingleAsync(task => task.Id == entryTaskId, cancellation);

        if (FlowExecutionTasks.IsClosed(entry.Status))
            return;

        entry.Data = ItemDataEdits.WithDependsOn(entry.Data, [startedId]);
        await db.SaveChangesAsync(cancellation);
    }

    // The definition of the execution while it runs; null once it ended.
    private static Task<string?> RunningDefinitionAsync(PowerLoomDbContext db, string executionId, CancellationToken cancellation)
    {
        return db.FlowExecutions.AsNoTracking().Where(row => row.Id == executionId && row.Status == FlowStatuses.Running).Select(row => row.Definition).SingleOrDefaultAsync(cancellation);
    }

    private static async Task<string?> EntryTaskIdAsync(PowerLoomDbContext db, string executionId, FlowGraph graph, CancellationToken cancellation)
    {
        var entry = graph.StartNodes.FirstOrDefault();

        if (entry is null)
            return null;

        var key = FlowTaskData.KeyOf(executionId, entry.Id);
        var found = await db.Database.SqlQuery<string>($"select id as \"Value\" from local_item where data->>'key' = {key} limit 1").ToListAsync(cancellation);

        return found.FirstOrDefault();
    }

    private static Problem Unreadable(LocalItem item) => Unstartable(item, "its hand-off can't be read");

    private static Problem Unstartable(LocalItem item, string reason) => Problem.Conflict($"{item.Id} can't be approved: {reason}. It stays open for a person.");
}
