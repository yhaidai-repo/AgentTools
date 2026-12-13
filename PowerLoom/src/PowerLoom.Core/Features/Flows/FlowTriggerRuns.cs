using System.Runtime.ExceptionServices;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using PowerLoom.Contracts;
using PowerLoom.Domain.SyncTriggers;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Flows;

// What a sync event of a vault starts (user decisions 2026-11-09, 2026-11-11: the syncs always publish): every flow of the vault that listens to the
// trigger runs once, in one execution each; with none listening the event is only recorded. The event is recorded first and
// once (flow_trigger_event), claimed by one message at a time (FlowTriggerEvents.ClaimAsync), and what became of each flow is the execution it started: a retried message after an unexpected
// failure runs only the flows that have none, so a paid run never starts twice, and the event shows `failed` with the error until
// then. Approval: the flow's own setting (FlowRunTargets.ApprovalOf), ask by default. A flow refused because its PBI has an active
// execution (FlowTargetGuard) waits instead of being dropped: a New-bug event has already handed its bugs over, so dropping it would
// lose them. The flows of one trigger on one PBI therefore run one after another. A pull request has no PBI and every event makes its
// own review task, so the guard never holds it: a flow still reviewing a PR (PullRequestExecutions) makes its next event for that PR wait too.
public sealed class FlowTriggerRuns(PowerLoomDbContext db, FlowExecutions executions, IOptions<FlowTriggerOptions> options, ILogger<FlowTriggerRuns> logger)
{
    public async Task HandleAsync(SyncTriggerRaised raised, CancellationToken cancellation)
    {
        var eventId = await FlowTriggerEvents.ClaimAsync(db, raised, cancellation);

        if (eventId is null)
        {
            logger.LogDebug("flow trigger {Trigger} {Subject} in {Vault}: handled before", raised.Trigger, raised.SubjectKey, raised.Vault);

            return;
        }

        try
        {
            await RunClaimedAsync(raised, eventId.Value, cancellation);
        }
        catch
        {
            // An error before the outcome was written (the flows' query, the database) must not leave the claim held: the retry would
            // find the event "handled before". The outcomes RunFlowsAsync wrote itself stay (failed, partial).
            await FlowTriggerEvents.ReleaseAsync(db, eventId.Value, CancellationToken.None);

            throw;
        }
    }

    private async Task RunClaimedAsync(SyncTriggerRaised raised, long eventId, CancellationToken cancellation)
    {
        var flowIds = await ListeningFlowIdsAsync(raised, cancellation);

        if (flowIds.Count == 0)
            await FlowTriggerEvents.FinishAsync(db, eventId, FlowTriggerOutcomes.NoFlow, null, cancellation);
        else
            await RunFlowsAsync(raised, new TriggeredRun(eventId, raised.Trigger, raised.Payload, raised.SubjectKey), flowIds, cancellation);
    }

    // One query: the vault's flows with the trigger, in id order.
    private async Task<List<string>> ListeningFlowIdsAsync(SyncTriggerRaised raised, CancellationToken cancellation)
    {
        var listening = db.Flows.AsNoTracking().Where(flow => flow.Vault == raised.Vault && flow.Trigger == raised.Trigger);

        return await ForTheEventsFlow(listening, raised).OrderBy(flow => flow.Id).Select(flow => flow.Id).ToListAsync(cancellation);
    }

    // A mail event is one mail's for one flow (its filter matched that flow); the other events go to every flow with the trigger.
    private static IQueryable<Flow> ForTheEventsFlow(IQueryable<Flow> flows, SyncTriggerRaised raised)
    {
        return raised.Payload.FlowId is { } flowId ? flows.Where(flow => flow.Id == flowId) : flows;
    }

    private async Task RunFlowsAsync(SyncTriggerRaised raised, TriggeredRun triggered, List<string> flowIds, CancellationToken cancellation)
    {
        var alreadyStarted = await db.FlowExecutions.AsNoTracking().Where(execution => execution.TriggerEventId == triggered.EventId).Select(execution => execution.FlowId).ToListAsync(cancellation);
        var results = new List<FlowTriggerRunResult>();

        foreach (var flowId in flowIds.Except(alreadyStarted))
            results.Add(await RunFlowAsync(raised, triggered, flowId, cancellation));

        var failures = results.Where(result => !result.Started).ToList();
        var startedCount = alreadyStarted.Count + results.Count - failures.Count;

        await RecordOutcomeAsync(raised, triggered.EventId, startedCount, failures, cancellation);
        logger.LogInformation("flow trigger {Trigger} {Subject} in {Vault}: {Started} of {Flows} flow(s) started", raised.Trigger, raised.SubjectKey, raised.Vault, startedCount, flowIds.Count);
        ThrowFirstError(failures);
    }

    private async Task RecordOutcomeAsync(SyncTriggerRaised raised, long eventId, int startedCount, List<FlowTriggerRunResult> failures, CancellationToken cancellation)
    {
        var detail = failures.Count == 0 ? null : string.Join(" ", failures.Select(failure => failure.Failure));
        var waiting = failures.FirstOrDefault(failure => failure.Waiting);

        if (waiting is null)
        {
            await FlowTriggerEvents.FinishAsync(db, eventId, OutcomeOf(startedCount, failures), detail, cancellation);

            return;
        }

        await WaitOrGiveUpAsync(raised, eventId, startedCount, waiting.Busy!, detail!, cancellation);
    }

    // Giving up keeps the flows that started: the event ends partial then, failed when none did.
    private async Task WaitOrGiveUpAsync(SyncTriggerRaised raised, long eventId, int startedCount, FlowTargetRefusal busy, string detail, CancellationToken cancellation)
    {
        var since = await FlowTriggerEvents.WaitingSinceAsync(db, eventId, cancellation);
        var maxWait = options.Value.MaxWait;

        if (since is null || DateTime.UtcNow - since.Value < maxWait)
        {
            await FlowTriggerEvents.WaitAsync(db, eventId, busy.HolderId, detail, cancellation);

            return;
        }

        logger.LogWarning("flow trigger {Trigger} {Subject} in {Vault}: gave up after waiting {Days} days for {Holder}", raised.Trigger, raised.SubjectKey, raised.Vault, options.Value.MaxWaitDays, busy.HolderId);
        await FlowTriggerEvents.FinishAsync(db, eventId, startedCount == 0 ? FlowTriggerOutcomes.Failed : FlowTriggerOutcomes.Partial, $"Gave up after waiting {options.Value.MaxWaitDays} days for {busy.HolderId ?? "the active execution on the PBI"}. {detail}", cancellation);
    }

    // A flow that threw leaves the event resumable (failed, or partial when others started); one that was only refused doesn't.
    private static string OutcomeOf(int startedCount, List<FlowTriggerRunResult> failures)
    {
        if (startedCount == 0)
            return failures.All(failure => failure.Skipped) ? FlowTriggerOutcomes.Skipped : FlowTriggerOutcomes.Failed;

        return failures.Any(failure => failure.Error is not null) ? FlowTriggerOutcomes.Partial : FlowTriggerOutcomes.Started;
    }

    // A flow that can't start leaves the other flows of the trigger running; an unexpected failure is thrown after the event shows it.
    private async Task<FlowTriggerRunResult> RunFlowAsync(SyncTriggerRaised raised, TriggeredRun triggered, string flowId, CancellationToken cancellation)
    {
        try
        {
            return await SkippedAsync(raised, flowId, cancellation) ?? await BusyOnPullRequestAsync(raised, flowId, cancellation) ?? await StartAsync(raised, triggered, flowId, cancellation);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            return Failed(new FlowTriggerRunResult(flowId, null, error));
        }
    }

    private async Task<FlowTriggerRunResult> StartAsync(SyncTriggerRaised raised, TriggeredRun triggered, string flowId, CancellationToken cancellation)
    {
        var started = await executions.StartRunAsync(flowId, new RunFlowInput(raised.Vault, TargetOf(raised)), triggered, cancellation);

        return started.Outcome.Ok ? new FlowTriggerRunResult(flowId, null, null) : Failed(Refused(raised, flowId, started));
    }

    // A flow that would only repeat work that exists is left out, and the event says why.
    private async Task<FlowTriggerRunResult?> SkippedAsync(SyncTriggerRaised raised, string flowId, CancellationToken cancellation)
    {
        return await SkippedForDraftAsync(raised, flowId, cancellation) ?? await SkippedForScheduleAsync(raised, flowId, cancellation);
    }

    // Two flows on one New draft, or a hand-off that made the docs task first: the draft has one task (one draft per task), so the flow
    // that finds an unfinished task for it is left out.
    private async Task<FlowTriggerRunResult?> SkippedForDraftAsync(SyncTriggerRaised raised, string flowId, CancellationToken cancellation)
    {
        if (raised.Payload.Draft is not { } draft)
            return null;

        var taken = await DraftTasks.NamesWithUnfinishedTaskAsync(db, raised.Vault, [draft.Name], cancellation);

        if (!taken.Contains(draft.Name))
            return null;

        logger.LogInformation("flow trigger {Trigger} {Subject} in {Vault}: flow {Flow} skipped, draft {Draft} has an unfinished docs task", raised.Trigger, raised.SubjectKey, raised.Vault, flowId, draft.Name);

        return new FlowTriggerRunResult(flowId, $"Skipped, draft {draft.Name} already has an unfinished docs task.", null, Skipped: true);
    }

    // A tick finding the flow's previous scheduled execution still active is left out, so scheduled runs never pile up.
    private async Task<FlowTriggerRunResult?> SkippedForScheduleAsync(SyncTriggerRaised raised, string flowId, CancellationToken cancellation)
    {
        if (!FlowTriggers.IsSchedule(raised.Trigger))
        {
            return null;
        }

        var active = await ActiveScheduledExecutionAsync(flowId, cancellation);

        if (active is null)
        {
            return null;
        }

        logger.LogInformation("flow trigger {Trigger} {Subject} in {Vault}: flow {Flow} skipped, its scheduled execution {Execution} is still active", raised.Trigger, raised.SubjectKey, raised.Vault, flowId, active);

        return new FlowTriggerRunResult(flowId, $"Skipped, the previous scheduled execution {active} is still active.", null, Skipped: true);
    }

    private Task<string?> ActiveScheduledExecutionAsync(string flowId, CancellationToken cancellation)
    {
        return db.FlowExecutions.AsNoTracking()
            .Where(execution => execution.FlowId == flowId && !FlowStatuses.Finished.Contains(execution.Status))
            .Where(execution => db.FlowTriggerEvents.Any(raised => raised.Id == execution.TriggerEventId && raised.Trigger == FlowTriggers.Schedule))
            .OrderByDescending(execution => execution.StartedAt)
            .Select(execution => execution.Id)
            .FirstOrDefaultAsync(cancellation);
    }

    private async Task<FlowTriggerRunResult?> BusyOnPullRequestAsync(SyncTriggerRaised raised, string flowId, CancellationToken cancellation)
    {
        if (!FlowTriggers.IsPullRequest(raised.Trigger) || raised.Payload.PrId is not { } prId)
        {
            return null;
        }

        var holder = await PullRequestExecutions.ActiveOfFlowAsync(db, flowId, prId, cancellation);

        if (holder is null)
        {
            return null;
        }

        var problem = $"{holder.Id} (flow \"{holder.FlowName}\") is still reviewing PR {prId}: this flow's PR events run one after another.";

        logger.LogInformation("flow trigger {Trigger} {Subject} in {Vault}: flow {Flow} not started, waits for {Holder} to finish reviewing PR {Pr}", raised.Trigger, raised.SubjectKey, raised.Vault, flowId, holder.Id, prId);

        return new FlowTriggerRunResult(flowId, problem, null, new FlowTargetRefusal(Problem.Conflict(problem), true, holder.Id));
    }

    // Only the guard's busy refusal waits; any other refusal is dropped.
    private FlowTriggerRunResult Refused(SyncTriggerRaised raised, string flowId, FlowStart started)
    {
        var busy = started.Refusal is { Busy: true } refusal ? refusal : null;
        var problem = started.Outcome.Problem!.Detail;

        logger.LogInformation("flow trigger {Trigger} {Subject} in {Vault}: flow {Flow} not started, {Disposition}: {Problem}", raised.Trigger, raised.SubjectKey, raised.Vault, flowId, busy is null ? "dropped" : "waits for the PBI's active execution to end", problem);

        return new FlowTriggerRunResult(flowId, problem, null, busy);
    }

    // What the failed start left in the context (a rolled-back execution, a task) must not reach the next flow's save.
    private FlowTriggerRunResult Failed(FlowTriggerRunResult result)
    {
        db.ChangeTracker.Clear();

        return result;
    }

    private static void ThrowFirstError(List<FlowTriggerRunResult> failures)
    {
        var error = failures.Select(failure => failure.Error).FirstOrDefault(candidate => candidate is not null);

        if (error is not null)
            ExceptionDispatchInfo.Capture(error).Throw();
    }

    // The run makes its first task (FlowRunTargets): for a bug batch on its parent PBI, for a new PBI on itself, for a pull request
    // its review task, for a mail or a draft its own task (no PBI).
    private static FlowTargetInput TargetOf(SyncTriggerRaised raised)
    {
        return new FlowTargetInput(FlowTargetKinds.NewTask, HasNoPbi(raised.Trigger) ? null : raised.Payload.PbiId, null);
    }

    private static bool HasNoPbi(string trigger) => FlowTriggers.IsPullRequest(trigger) || FlowTriggers.IsMail(trigger) || FlowTriggers.IsDraft(trigger) || FlowTriggers.IsSchedule(trigger);
}
