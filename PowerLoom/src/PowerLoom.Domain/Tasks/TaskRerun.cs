using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Domain.Tasks;

// "Re-run" on a finished or cancelled agent task (user decision 2026-10-02; a cancel must be undoable, 2026-11-19), or on one that failed and waits for another attempt
// (user request 2026-10-25: a run that failed on a bug that is fixed now starts afresh, its attempts not used up): back
// to open with a fresh start (attempts, held reasons, hand-on reset); the dispatcher runs it on the agent's next dispatch
// or "Run now", after the usual checks.
// Its next run continues the last run's conversation when that run didn't succeed, unless `startOver` is asked
// (user decision 2026-10-19).
public static class TaskRerun
{
    private const string Actor = "human";
    private const string EmptyHeldBy = "[]";

    // A task waiting for its flow stays held: reopening it would hand it to the dispatcher outside the flow.
    public static bool IsRerunnable(LocalItem item) => IsAgentTask(item) && !FlowTasks.IsWaitingForFlow(item) && (item.Status is ItemStatus.Done or ItemStatus.Blocked or ItemStatus.Cancelled || HasFailed(item));

    public static bool IsAgentTask(LocalItem item) => AgentStages.AgentIdOf(item.Assignee) is not null && item.Kind != ItemKinds.ResearchResult;

    // Open again after a failed run (an attempt counted) or held with a reason (a rate limit, a check that failed).
    private static bool HasFailed(LocalItem item) => item.Status == ItemStatus.Open && (item.Attempts > 0 || item.HeldBy != EmptyHeldBy);

    public static async Task<Outcome<string>> RerunAsync(PowerLoomDbContext db, int? adoId, string itemId, bool startOver, CancellationToken cancellation, string actor = Actor)
    {
        var task = await ItemScope.FindAsync(db, adoId, itemId, cancellation);

        if (task is null || !IsRerunnable(task))
            return Outcome<string>.Failure(RefusalOf(task, adoId, itemId));

        if (await IsInFinishedExecutionAsync(db, task, cancellation))
            return Outcome<string>.Failure(Problem.Conflict($"{itemId} belongs to flow execution {task.FlowExecutionId}, which is finished: continue that execution (its Continue reopens the step), or start a flow on the task."));

        await ReopenAsync(db, task, startOver, cancellation, actor);

        return Outcome<string>.Success(task.Id);
    }

    // Reopened alone it would run with the flow's markers outside any live execution.
    private static Task<bool> IsInFinishedExecutionAsync(PowerLoomDbContext db, LocalItem task, CancellationToken cancellation)
    {
        var executionId = task.FlowExecutionId;

        return executionId is null ? Task.FromResult(false) : db.FlowExecutions.AnyAsync(execution => execution.Id == executionId && FlowTasks.FinishedExecutions.Contains(execution.Status), cancellation);
    }

    private static Problem RefusalOf(LocalItem? task, int? adoId, string itemId)
    {
        if (task is not null && FlowTasks.IsWaitingForFlow(task))
            return Problem.Conflict($"{itemId} waits for flow {FlowTasks.HeldForOf(task.Data)}; run it from that flow's Run popover.");

        if (task is { Status: ItemStatus.InProgress } && IsAgentTask(task))
        {
            return Problem.Conflict($"{itemId} is in progress: wait for its run to end, or stop it (Stop also frees it when no run is active), then continue it.");
        }

        return Problem.Conflict($"{itemId} isn't a finished, cancelled or failed agent task of {ItemScope.PbiLabel(adoId)}.");
    }

    // The reopening itself, for a task the caller has found and checked (a flow execution's re-run reopens a cancelled one too). What an
    // Auto flow's wake-up noted about it goes, and with an execution's entry what it noted about the execution's items (CoordinatorMarks).
    // A person's re-run also starts its count of partial results anew; the Coordinator's keeps it, so an Auto flow can't loop on them.
    public static async Task ReopenAsync(PowerLoomDbContext db, LocalItem task, bool startOver, CancellationToken cancellation, string actor = Actor)
    {
        task.Attempts = 0;
        task.HeldBy = EmptyHeldBy;
        task.HandedOnAt = null;
        task.StartOver = startOver;
        task.Data = ItemDataEdits.Without(CoordinatorMarks.WithoutOwn(task.Data), ItemData.WaivedItemsKey);

        if (actor == Actor)
            task.Data = ItemDataEdits.Without(task.Data, ItemData.PartialResultsKey);

        await ItemStatusChange.SetAsync(db, task, ItemStatus.Open, actor, null, cancellation);
        await CoordinatorMarks.ForgetOfEntryAsync(db, task, cancellation);
    }
}
