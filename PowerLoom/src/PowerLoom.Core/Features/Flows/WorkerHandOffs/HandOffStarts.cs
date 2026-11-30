using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Agents.RunOutputs;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.WorkerHandOffs.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Flows.WorkerHandOffs;

// A worker's hand-off to another node of an orchestrated flow is held as a question (user decision 2026-11-30; the runner's
// workerHandOffHold) instead of starting that node. Approving it, as the Coordinator on Auto or a person on Ask, writes the next node's
// task as the worker's run would have, through the item writer that places and numbers every task, with its hand-off row, and makes it a
// task of the flow's entry so the Coordinator waits for it and reads its result. Rejecting or dismissing it writes nothing. A hand-off
// whose execution has ended starts nothing.
public static class HandOffStarts
{
    /// <summary>The key of the hand-off question's data that names the task its approval started.</summary>
    public const string StartedTaskKey = "startedTask";

    /// <summary>After an item closed: writes the next node's task when it is an approved hand-off. The task's id; null when nothing was written.</summary>
    public static async Task<string?> AfterCloseAsync(PowerLoomDbContext db, LocalItem closed, ItemStatus status, CancellationToken cancellation)
    {
        if (!WorkerHandOffMarks.IsHandOff(closed) || status != ItemStatus.Answered || !WorkerHandOffMarks.IsApproved(closed))
            return null;

        var mark = WorkerHandOffMarks.MarkOf(closed);
        var definition = mark is null ? null : await RunningDefinitionAsync(db, mark.ExecutionId, cancellation);

        if (mark is null || definition is null)
            return null;

        await using var own = db.Database.CurrentTransaction is null ? await db.Database.BeginTransactionAsync(cancellation) : null;

        var started = await StartAsync(db, mark, definition, cancellation);

        if (started is null)
            return null;

        closed.Data = ItemDataEdits.With(closed.Data, StartedTaskKey, started);
        await db.SaveChangesAsync(cancellation);

        if (own is not null)
            await own.CommitAsync(cancellation);

        return started;
    }

    private static async Task<string?> StartAsync(PowerLoomDbContext db, WorkerHandOffMark mark, string definition, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<ItemSpec>(mark.Item, "worker hand-off");

        if (!read.Ok)
            return null;

        var entryTask = await EntryTaskIdAsync(db, mark.ExecutionId, definition, cancellation);
        var spec = read.Value! with { ParentId = entryTask ?? read.Value!.ParentId };
        var (id, _) = await ItemWriter.WriteAsync(new OutputContext(mark.RunId, db), spec, cancellation);

        return id;
    }

    // The definition of the execution while it runs; null once it ended, so a hand-off approved late writes nothing.
    private static Task<string?> RunningDefinitionAsync(PowerLoomDbContext db, string executionId, CancellationToken cancellation)
    {
        return db.FlowExecutions.AsNoTracking().Where(row => row.Id == executionId && row.Status == FlowStatuses.Running).Select(row => row.Definition).SingleOrDefaultAsync(cancellation);
    }

    // The entry's task is the Coordinator's: what it has called is what it waits for.
    private static async Task<string?> EntryTaskIdAsync(PowerLoomDbContext db, string executionId, string definition, CancellationToken cancellation)
    {
        var entry = FlowGraph.Of(FlowJson.Parse(definition)).StartNodes.FirstOrDefault();

        if (entry is null)
            return null;

        var key = FlowTaskData.KeyOf(executionId, entry.Id);
        var found = await db.Database.SqlQuery<string>($"select id as \"Value\" from local_item where data->>'key' = {key} limit 1").ToListAsync(cancellation);

        return found.FirstOrDefault();
    }
}
