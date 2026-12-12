using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Forms;
using PowerLoom.Domain.Tasks.Forms.Models;
using PowerLoom.Domain.Tasks.HumanSteps;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Flows.Coordinator.Models;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.WorkerHandOffs;
using PowerLoom.Features.Tasks;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using System.Text.Json;
using System.Text.Json.Nodes;
using Wolverine;

namespace PowerLoom.Features.Flows.Coordinator;

// An Auto orchestrated flow's Coordinator answers or dismisses an open item of its own execution, continues a blocked task of it, or approves a
// worker's hand-off to the next node (which starts that node's task, HandOffStarts), in a person's place (user decision 2026-11-26: Auto is
// not interrupted). What it may touch is decided here from stored data alone
// (CoordinatorScope, CoordinatorItems, CoordinatorPersonOnly), bounded by CoordinatorCaps. Each action is recorded in the entry task's
// decision log as an assumption, the item's status history names the Coordinator and its execution, and an answer is stored as the
// Coordinator's. The entry task's row is locked for the action, so calls made together are counted against the caps one after the other,
// and the item's row, so a person who closes it at the same time and the Coordinator can't both succeed (ItemClosing.CloseHeldAsync).
public sealed class CoordinatorResolution(PowerLoomDbContext db, IMessageBus bus, FlowAdvancer flows)
{
    // How a stored answer and an assumption name who gave them.
    public const string AnsweredBy = "coordinator";

    private const int WhatMax = CoordinationRules.MaxWhatLength;

    public static string ActorOf(CoordinatedExecution execution) => $"{AnsweredBy}:{execution.ExecutionId}";

    public async Task<Outcome<CoordinatorResolved>> ResolveAsync(long runId, CoordinatorResolveRequest request, CancellationToken cancellation)
    {
        var problem = RequestProblem(request);
        var scope = problem is null ? await CoordinatorScope.OfRunAsync(db, runId, cancellation) : Outcome<CoordinatedExecution>.Failure(problem);

        if (!scope.Ok)
            return Outcome<CoordinatorResolved>.Failure(scope.Problem);

        var resolved = await ResolveInTransactionAsync(scope.Value, runId, request, cancellation);

        if (resolved.Ok)
            await AfterResolveAsync(scope.Value, request.ItemId, cancellation);

        return resolved;
    }

    private async Task<Outcome<CoordinatorResolved>> ResolveInTransactionAsync(CoordinatedExecution execution, long runId, CoordinatorResolveRequest request, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var locked = await LockEntryAsync(execution, runId, cancellation);

        if (!locked.Ok)
            return Outcome<CoordinatorResolved>.Failure(locked.Problem);

        var entry = locked.Value;
        var item = await CoordinatorItems.FindHeldAsync(db, execution, request.ItemId, cancellation);
        var refusal = await RefusalAsync(execution, entry, item, request, runId, cancellation);

        if (refusal is not null)
        {
            await transaction.CommitAsync(cancellation);

            return Outcome<CoordinatorResolved>.Failure(refusal);
        }

        var applied = await ApplyAsync(execution, item!, request, runId, cancellation);
        var recorded = applied.Ok ? RecordDecision(entry, item!, request, runId) : null;

        if (!applied.Ok || recorded is not null)
            return Outcome<CoordinatorResolved>.Failure(applied.Problem ?? recorded!);

        await db.SaveChangesAsync(cancellation);
        await transaction.CommitAsync(cancellation);

        return applied;
    }

    // The scope was read before the lock: while the call waited, the run may have ended or the execution been cancelled.
    private async Task<Outcome<LocalItem>> LockEntryAsync(CoordinatedExecution execution, long runId, CancellationToken cancellation)
    {
        var entry = await TaskLocks.LockAsync(db, execution.EntryTaskId, cancellation);
        var scope = await CoordinatorScope.OfRunAsync(db, runId, cancellation);

        if (entry is null || !scope.Ok)
            return Outcome<LocalItem>.Failure(scope.Problem ?? Problem.Forbidden($"RUN-{runId}'s entry task {execution.EntryTaskId} is gone: it may not answer or continue anything in a person's place."));

        return Outcome<LocalItem>.Success(entry);
    }

    // An item it may not touch, or a cap that is reached, refuses the action; an item of its own execution it was refused is marked as shown
    // to this run, so it doesn't wake the Coordinator again for nothing (and a task that keeps asking is blocked).
    private async Task<Problem?> RefusalAsync(CoordinatedExecution execution, LocalItem entry, LocalItem? item, CoordinatorResolveRequest request, long runId, CancellationToken cancellation)
    {
        if (item is null)
            return Problem.Forbidden($"{request.ItemId} is no item of your flow execution {execution.ExecutionId}: you may act only on what waits in it.");

        var record = CoordinationData.Of(entry.Data);
        var raisedBy = CoordinatorItems.RaisedByOf(item);
        var refusal = PersonOnlyProblem(item) ?? CoordinatorCaps.ProblemOf(record, request.Action, raisedBy);

        if (refusal is null)
            return null;

        await CoordinatorItems.MarkSeenAsync(db, [item.Id], runId, cancellation);

        if (CoordinatorCaps.EndsTheRaisingTask(record, request.Action, raisedBy))
            await BlockRaisingTaskAsync(execution, raisedBy, cancellation);

        return refusal;
    }

    private static Problem? PersonOnlyProblem(LocalItem item)
    {
        var reason = CoordinatorPersonOnly.ReasonOf(item);

        return reason is null ? null : Problem.Conflict($"{item.Id} stays for a person: {reason}. Leave it and say in your result that it waits.");
    }

    // A worker that keeps asking ends: its task, still waiting for an answer, is blocked for a person.
    private async Task BlockRaisingTaskAsync(CoordinatedExecution execution, string taskId, CancellationToken cancellation)
    {
        var task = await CoordinatorItems.FindHeldAsync(db, execution, taskId, cancellation);

        if (task is null || !AgentStages.IsAgentTask(task.Assignee) || task.Status != ItemStatus.Open)
            return;

        var reason = $"The Coordinator answered {CoordinatorCaps.MaxAnswersPerRaisingTask} items this task raised, the most per task, and it still asks: Continue or cancel it.";

        await TaskClaims.BlockAsync(db, task.Id, [reason], ActorOf(execution), cancellation);
    }

    private Task<Outcome<CoordinatorResolved>> ApplyAsync(CoordinatedExecution execution, LocalItem item, CoordinatorResolveRequest request, long runId, CancellationToken cancellation)
    {
        if (request.Action == CoordinatorActions.Rerun)
            return RerunAsync(execution, item, cancellation);

        if (request.Action == CoordinatorActions.Approve)
            return ApproveHandOffAsync(execution, item, cancellation);

        if (request.Action == CoordinatorActions.Answer && WorkerHandOffMarks.IsHandOff(item))
            return Task.FromResult(Outcome<CoordinatorResolved>.Failure(Problem.Invalid($"{item.Id} is a worker's hand-off: approve or dismiss it.")));

        return AgentStages.IsAgentTask(item.Assignee) ? CancelTaskAsync(execution, item, request, cancellation) : CloseForPersonAsync(execution, item, request, runId, cancellation);
    }

    // Only a blocked task (a run that ended blocked, or was stopped) is re-run: one that waits or works goes on by itself.
    private async Task<Outcome<CoordinatorResolved>> RerunAsync(CoordinatedExecution execution, LocalItem item, CancellationToken cancellation)
    {
        if (!AgentStages.IsAgentTask(item.Assignee) || item.Status != ItemStatus.Blocked || !TaskRerun.IsRerunnable(item))
            return Outcome<CoordinatorResolved>.Failure(Problem.Conflict($"{item.Id} is no blocked agent task, so there is nothing to continue: answer or dismiss what it waits for instead."));

        await TaskRerun.ReopenAsync(db, item, startOver: false, cancellation, ActorOf(execution));

        return Resolved(item);
    }

    // Approve is the Approve button of the hand-off's question: the close starts the next node's task, in the same transaction (HandOffStarts).
    // A hand-off that starts nothing is refused whole, so the question stays open.
    private async Task<Outcome<CoordinatorResolved>> ApproveHandOffAsync(CoordinatedExecution execution, LocalItem item, CancellationToken cancellation)
    {
        if (!WorkerHandOffMarks.IsHandOff(item))
            return Outcome<CoordinatorResolved>.Failure(Problem.Conflict($"{item.Id} is no worker's hand-off, so there is nothing to approve: answer or dismiss it instead."));

        var answers = new Dictionary<string, JsonElement> { [WorkerHandOffMarks.DecisionField] = JsonSerializer.SerializeToElement(WorkerHandOffMarks.ApproveOption) };

        return await CloseAsync(execution, item, new CloseItemRequest(item.Id, item.PbiId, CloseDecision.Answer, null, false, answers), cancellation);
    }

    private async Task<Outcome<CoordinatorResolved>> CancelTaskAsync(CoordinatedExecution execution, LocalItem item, CoordinatorResolveRequest request, CancellationToken cancellation)
    {
        if (request.Action == CoordinatorActions.Answer)
            return Outcome<CoordinatorResolved>.Failure(Problem.Invalid($"{item.Id} is an agent task: continue it, or dismiss it to cancel it."));

        return await CloseAsync(execution, item, new CloseItemRequest(item.Id, item.PbiId, CloseDecision.Cancel, request.Why.Trim(), false), cancellation);
    }

    // A question is answered or dismissed, a person's task done or cancelled, through the checks and the close a person's goes through (a
    // form's answers, a repo question's repos). An answer is stored as the Coordinator's and marked an assumption.
    private async Task<Outcome<CoordinatorResolved>> CloseForPersonAsync(CoordinatedExecution execution, LocalItem item, CoordinatorResolveRequest request, long runId, CancellationToken cancellation)
    {
        var isAnswer = request.Action == CoordinatorActions.Answer;

        if (isAnswer && item.Kind == ItemKinds.Human && HumanStepTargets.HasTarget(item.Data))
            return Outcome<CoordinatorResolved>.Failure(Problem.Conflict($"{item.Id} changes PowerLoom settings: only a person can do it in the task."));

        var text = isAnswer ? request.Answer?.Trim() : request.Why.Trim();
        var closed = await CloseAsync(execution, item, new CloseItemRequest(item.Id, item.PbiId, DecisionOf(item, isAnswer), string.IsNullOrEmpty(text) ? null : text, false, request.Answers), cancellation);

        if (closed.Ok && isAnswer)
            StoreAssumption(item, runId);

        return closed;
    }

    // A person's task is done or cancelled; a question answered or dismissed.
    private static CloseDecision DecisionOf(LocalItem item, bool isAnswer)
    {
        if (item.Kind == ItemKinds.Human)
            return isAnswer ? CloseDecision.Done : CloseDecision.Cancel;

        return isAnswer ? CloseDecision.Answer : CloseDecision.Dismiss;
    }

    private async Task<Outcome<CoordinatorResolved>> CloseAsync(CoordinatedExecution execution, LocalItem item, CloseItemRequest close, CancellationToken cancellation)
    {
        var problem = await ItemClosing.CloseProblemAsync(db, item, close, cancellation);

        if (problem is not null)
            return Outcome<CoordinatorResolved>.Failure(problem);

        var closed = await HandOffStarts.CloseAndStartAsync(db, item, async () => Outcome<ItemStatus>.Success(await ItemClosing.CloseAsync(db, item, close, cancellation, ActorOf(execution), AnsweredBy)), cancellation);

        if (!closed.Ok)
            return Outcome<CoordinatorResolved>.Failure(closed.Problem);

        await AccessAnchors.AfterCloseAsync(db, item, closed.Value, cancellation);

        return Resolved(item);
    }

    // An item without a form gets its answer stored as a form's would be, so every reader sees who gave it.
    private static void StoreAssumption(LocalItem item, long runId)
    {
        if (!AnswerForms.Has(item.Data))
            ItemAnswers.Store(item, new FormAnswer(new JsonObject(), item.Resolution, AnsweredBy, DateTime.UtcNow));

        item.Data = ItemDataEdits.With(item.Data, "assumption", new { option = item.Resolution ?? "", by = AnsweredBy, runId });
    }

    private Problem? RecordDecision(LocalItem entry, LocalItem item, CoordinatorResolveRequest request, long runId)
    {
        var action = new CoordinatorAction(item.Id, request.Action, CoordinatorItems.RaisedByOf(item));
        var decision = new CoordinationDecision(Shortened(WhatOf(item, request.Action)), request.Why.Trim(), true, runId, DateTime.UtcNow, action);
        var changed = CoordinationRules.WithDecision(CoordinationData.Of(entry.Data), decision);

        if (changed.Ok)
            entry.Data = CoordinationData.With(entry.Data, changed.Value);

        return changed.Problem;
    }

    private async Task AfterResolveAsync(CoordinatedExecution execution, string itemId, CancellationToken cancellation)
    {
        var item = await db.LocalItems.FindAsync([itemId], cancellation);

        await PbiChanges.PublishItemAsync(db, bus, item?.PbiId, itemId, ActorOf(execution), cancellation);

        if (item is null)
            return;

        await flows.AdvanceForTaskAsync(item, cancellation);
        await SatisfiedTasks.AfterItemClosedAsync(db, bus, flows, item, cancellation);
    }

    private static string WhatOf(LocalItem item, string action)
    {
        var verb = action switch
        {
            CoordinatorActions.Rerun => "Re-ran",
            CoordinatorActions.Approve => "Approved",
            CoordinatorActions.Answer => "Answered",
            _ => "Dismissed",
        };
        var answer = action == CoordinatorActions.Answer && item.Resolution is not null ? $": {item.Resolution}" : "";

        return $"{verb} {item.Id} ({item.Title}) in a person's place{answer}";
    }

    private static string Shortened(string text) => text.Length <= WhatMax ? text : text[..(WhatMax - 1)] + "…";

    private static Outcome<CoordinatorResolved> Resolved(LocalItem item) => Outcome<CoordinatorResolved>.Success(new CoordinatorResolved(item.Id, new KebabCaseNameTranslator().TranslateMemberName(item.Status.ToString()), ItemData.StringOf(item.Data, HandOffStarts.StartedTaskKey)));

    private static Problem? RequestProblem(CoordinatorResolveRequest request)
    {
        if (!CoordinatorActions.All.Contains(request.Action))
            return Problem.Invalid($"action: one of {string.Join(", ", CoordinatorActions.All)}.");

        if (string.IsNullOrWhiteSpace(request.Why) || request.Why.Trim().Length > CoordinationRules.MaxWhyLength)
            return Problem.Invalid($"why: say why, in at most {CoordinationRules.MaxWhyLength} characters.");

        return null;
    }
}
