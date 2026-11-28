using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Flows;

// What a start over runs the flow for (user decision 2026-11-11). A task is copied (title, description, repos and PBI),
// because the original already belongs to the old execution and its history should stay readable; the copy is linked to the
// old execution. An execution from before flows ran tasks only, with a PBI as its target, gets a first task on that PBI (its
// event's text in the description). A pull request execution gets a fresh review task from the same event. The bugs the old
// execution found go to the new one, so the copy's description lists them.
public sealed class FlowStartOverTargets(PowerLoomDbContext db)
{
    public async Task<Outcome<StartOverRun>> OfAsync(FlowExecution execution, CancellationToken cancellation)
    {
        var pullRequest = await PullRequestAsync(execution, cancellation);
        var origin = new StartedOver(execution.Id, null);

        if (pullRequest is not null)
            return Outcome<StartOverRun>.Success(new StartOverRun(new FlowTargetInput(FlowTargetKinds.NewTask, null, null), pullRequest, origin));

        if (execution.ItemId is null)
            return await FirstTaskOnPbiAsync(execution, cancellation);

        return await CopyOfTargetTaskAsync(execution, cancellation);
    }

    private async Task<Outcome<StartOverRun>> FirstTaskOnPbiAsync(FlowExecution execution, CancellationToken cancellation)
    {
        var first = new TaskCopy(null, await FlowTriggerText.EventTextAsync(db, execution, cancellation) ?? "", execution.PbiId, [], FlowTaskData.CreatedBy);

        return Outcome<StartOverRun>.Success(new StartOverRun(new FlowTargetInput(FlowTargetKinds.Task, null, null), null, new StartedOver(execution.Id, first)));
    }

    private async Task<Outcome<StartOverRun>> CopyOfTargetTaskAsync(FlowExecution execution, CancellationToken cancellation)
    {
        var original = await db.LocalItems.AsNoTracking().SingleOrDefaultAsync(item => item.Id == execution.ItemId && item.Status != ItemStatus.Deleted, cancellation);

        if (original is null)
            return Outcome<StartOverRun>.Failure(Problem.Conflict($"Task {execution.ItemId}, the target of {execution.Id}, is deleted, so there is nothing to copy; run the flow for a new task instead."));

        var copy = new TaskCopy(original.Title, WithoutBugs(original.Body ?? ""), original.PbiId, ItemData.StringsOf(original.Data, FlowTaskData.Repos), ItemData.StringOf(original.Data, ItemData.CreatedBy) ?? "user", CarriedData(original.Data));

        return Outcome<StartOverRun>.Success(new StartOverRun(new FlowTargetInput(FlowTargetKinds.Task, null, null), null, new StartedOver(execution.Id, copy)));
    }

    // What travels with the copy besides its text: the draft fields of a draft's task, the mail of a mail's task (the mail still gets one
    // reply) and the model its person chose for its runs.
    private static Dictionary<string, object?>? CarriedData(string? data)
    {
        var carried = DraftTasks.DataCarriedOver(data) ?? [];
        var runModel = RunModels.StoredIn(data);
        var mail = FlowTaskData.MailSourceOf(data);

        if (runModel is not null)
            carried[RunModels.Key] = runModel;

        if (mail is not null)
            carried[FlowTaskData.Mail] = mail;

        return carried.Count == 0 ? null : carried;
    }

    // The bugs the old execution found, added to the copy's description: read inside the start over's transaction, after the old
    // execution is locked, so none found meanwhile is missed.
    public async Task<StartedOver> WithBugsAsync(StartedOver origin, CancellationToken cancellation)
    {
        if (origin.Copy is not { } copy)
            return origin;

        var bugs = await FlowTriggerText.HandledBugsTextAsync(db, origin.FromExecutionId, cancellation);

        return origin with { Copy = copy with { Description = string.Join(BugBatchText.Paragraphs, new[] { copy.Description, bugs }.Where(text => !string.IsNullOrWhiteSpace(text))) } };
    }

    // A copy of a copy must not list the earlier execution's bugs twice.
    private static string WithoutBugs(string body)
    {
        var at = body.IndexOf($"{BugBatchText.Paragraphs}{FlowTriggerText.BugsHeader}", StringComparison.Ordinal);

        return at < 0 ? body : body[..at];
    }

    // Only a pull request needs its event again (the run creates the review task from it); the execution that starts over has none.
    private async Task<TriggeredRun?> PullRequestAsync(FlowExecution execution, CancellationToken cancellation)
    {
        var eventId = await FlowTriggerText.EventIdOfAsync(db, execution, cancellation);
        var raised = eventId is null ? null : await FlowTriggerText.RaisedAsync(db, eventId.Value, cancellation);

        return raised is { } event_ && FlowTriggers.IsPullRequest(event_.Trigger) ? new TriggeredRun(eventId!.Value, event_.Trigger, event_.Payload, event_.SubjectKey) : null;
    }
}
