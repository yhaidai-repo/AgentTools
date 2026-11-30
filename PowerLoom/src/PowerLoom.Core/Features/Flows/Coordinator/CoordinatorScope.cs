using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows.Coordinator.Models;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Flows.Coordinator;

// Where the Coordinator may act in a person's place (user decision 2026-11-26): only for the entry task of a running orchestrated execution
// whose stored snapshot says Auto, read from the database and never from what a run says. A fixed flow, an Ask flow, a worker's task, a
// finished execution, another execution or a chat is none of it.
public static class CoordinatorScope
{
    public static Task<CoordinatedExecution?> OfEntryTaskAsync(PowerLoomDbContext db, LocalItem task, CancellationToken cancellation) => OfEntryTaskAsync(db, task, requireAuto: true, cancellation);

    private static async Task<CoordinatedExecution?> OfEntryTaskAsync(PowerLoomDbContext db, LocalItem task, bool requireAuto, CancellationToken cancellation)
    {
        if (task.FlowExecutionId is null)
            return null;

        var execution = await db.FlowExecutions.AsNoTracking()
            .Where(row => row.Id == task.FlowExecutionId && row.Status == FlowStatuses.Running)
            .Select(row => new { row.Id, row.Vault, row.Definition })
            .SingleOrDefaultAsync(cancellation);

        if (execution is null || !IsEntry(FlowGraph.Of(FlowJson.Parse(execution.Definition)), task, execution.Id, requireAuto))
            return null;

        return new CoordinatedExecution(execution.Id, execution.Vault, task.Id);
    }

    // The run's own task, while that task is in progress and the run is its latest: an ended run, an agent session's worker run or an
    // earlier run of the task acts for nobody.
    public static async Task<Outcome<CoordinatedExecution>> OfRunAsync(PowerLoomDbContext db, long runId, CancellationToken cancellation)
    {
        var task = await RunningTaskOfAsync(db, runId, cancellation);
        var execution = task is null ? null : await OfEntryTaskAsync(db, task, cancellation);

        if (execution is null)
            return Outcome<CoordinatedExecution>.Failure(Problem.Forbidden($"RUN-{runId} is no running Coordinator of an Auto orchestrated flow execution: it may not answer or continue anything in a person's place."));

        return Outcome<CoordinatedExecution>.Success(execution);
    }

    // The same for the Coordinator of an orchestrated flow whatever its mode: what it does there asks a person's yes first in an Ask flow, which the
    // runner decides before it calls (the review's fix task, ReviewFixRunScope).
    public static async Task<Outcome<CoordinatedExecution>> OfOrchestratedRunAsync(PowerLoomDbContext db, long runId, CancellationToken cancellation)
    {
        var task = await RunningTaskOfAsync(db, runId, cancellation);
        var execution = task is null ? null : await OfEntryTaskAsync(db, task, requireAuto: false, cancellation);

        if (execution is null)
            return Outcome<CoordinatedExecution>.Failure(Problem.Forbidden($"RUN-{runId} is no running Coordinator of an orchestrated flow execution: it may not start a fix task for it."));

        return Outcome<CoordinatedExecution>.Success(execution);
    }

    private static async Task<LocalItem?> RunningTaskOfAsync(PowerLoomDbContext db, long runId, CancellationToken cancellation)
    {
        var taskId = await db.AgentRuns.AsNoTracking()
            .Where(run => run.Id == runId && run.EndedAt == null && run.ParentRunId == null)
            .Select(run => run.ItemId)
            .SingleOrDefaultAsync(cancellation);
        var task = taskId is null ? null : await db.LocalItems.AsNoTracking().SingleOrDefaultAsync(item => item.Id == taskId && item.Status == ItemStatus.InProgress, cancellation);

        return task is not null && await TaskLocks.IsLatestRunAsync(db, task.Id, runId, cancellation) ? task : null;
    }

    // The entry's task carries the entry node's key; the flow's own mode decides, not a node's override (user decision 2026-11-26).
    private static bool IsEntry(FlowGraph graph, LocalItem task, string executionId, bool requireAuto)
    {
        var entry = graph.Kind == FlowKinds.Orchestrated && (!requireAuto || graph.Approval == RunConfigs.Auto) ? graph.StartNodes.FirstOrDefault() : null;

        return entry is not null && ItemData.StringOf(task.Data, FlowTaskData.Key) == FlowTaskData.KeyOf(executionId, entry.Id);
    }
}
