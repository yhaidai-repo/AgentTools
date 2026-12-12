using Microsoft.EntityFrameworkCore;
using PowerLoom.Common.Extensions;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Agents.Dispatch;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Features.Flows.WorkerHandOffs;
using PowerLoom.Features.Tasks;
using PowerLoom.Infrastructure.Runner;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using Wolverine;

namespace PowerLoom.Features.Flows;

// A flow's executions: started here with the definition as it is now (the target task becomes the first agent's task in the
// same transaction, a task made for a sync event on a PBI included; the engine creates the other first nodes' tasks at once and
// the rest as their predecessors finish: FlowAdvancer), cancelled by the user (its waiting agent tasks with it, and its running ones:
// their runs are stopped as task_stop stops them, and once a run has kept what it has, its step ends cancelled; FlowRunStops).
// A failed, cancelled or done execution is continued (its stopped or chosen steps reopen and the engine carries on), as is a running one
// whose steps stopped with no run in progress (user decision 2026-11-30), and any execution can be re-run, which the code calls started
// over (user decisions 2026-11-11, 2026-11-30): a new one on the same target that ends
// the old one in the same transaction (the old one's waiting tasks are cancelled and its running step is stopped), so it does
// no more paid work, and takes over the bugs the old one found.
public sealed class FlowExecutions(PowerLoomDbContext db, FlowAdvancer advancer, FlowRunTargets targets, FlowStartOverTargets startOvers, FlowTargetGuard guard, FlowRunStops runStops, IRunnerClient runner, IMessageBus bus, ILogger<FlowExecutions> logger)
{
    private const string IdPrefix = "FX";

    private static readonly ItemStatus[] Waiting = [ItemStatus.Open, ItemStatus.Blocked];

    public Task<Outcome<FlowExecution>> RunAsync(string flowId, RunFlowInput input, CancellationToken cancellation) => RunAsync(flowId, input, null, cancellation);

    public async Task<Outcome<FlowExecution>> RunAsync(string flowId, RunFlowInput input, TriggeredRun? triggered, CancellationToken cancellation)
    {
        return (await StartRunAsync(flowId, input, triggered, cancellation)).Outcome;
    }

    // `triggered`: the sync event the run is for (FlowTriggerRuns); its executions carry the event's id.
    public async Task<FlowStart> StartRunAsync(string flowId, RunFlowInput input, TriggeredRun? triggered, CancellationToken cancellation)
    {
        var flow = await db.Flows.AsNoTracking().SingleOrDefaultAsync(row => row.Id == flowId && row.Vault == input.Vault, cancellation);

        if (flow is null)
            return FlowStart.Failed(Problem.NotFound($"Flow {flowId} isn't in vault {input.Vault}."));

        var saved = FlowJson.Parse(flow.Definition);
        var graph = FlowGraph.Of(saved);
        var problem = await targets.ProblemAsync(input.Vault, input.Target, graph, triggered, cancellation);

        if (problem is not null)
            return FlowStart.Failed(problem);

        var started = await StartAsync(flow, saved, input.Target, graph, triggered, null, cancellation);

        if (started.Outcome.Ok)
            await GetGoingAsync(started.Outcome.Value, graph, cancellation);

        return started;
    }

    // The execution goes back to running with the steps reopened (a running one stays so), in one transaction that begins with a conditional
    // status update (as ClaimAsync takes a task): of two continues at once, one wins and the other is told it changed.
    public async Task<Outcome<FlowExecution>> RerunAsync(string id, RerunFlowExecutionInput input, CancellationToken cancellation)
    {
        var execution = await FindInVaultAsync(id, input.Vault, cancellation);

        if (execution is null)
            return Failure(NotInVault(id, input.Vault));

        var problem = RerunProblem(execution, input.NodeIds ?? []) ?? await MovedTargetProblemAsync(execution, cancellation) ?? await SuccessorProblemAsync(id, cancellation);

        if (problem is not null)
            return Failure(problem);

        var reopened = await ReopenStepsAsync(execution, input, cancellation);

        if (!reopened.Ok)
            return reopened;

        var advanced = await advancer.AdvanceAsync(id, cancellation);

        await PbiChanges.PublishAsync(db, bus, await FlowAdvancer.TargetPbiIdAsync(db, advanced.Execution!, cancellation), FlowExecutionHistory.HumanActor, cancellation);

        return Outcome<FlowExecution>.Success(advanced.Execution!);
    }

    // A new execution on the same target and the flow as it is now. What it needs is checked first; then the old execution
    // ends and the new one is created in one transaction, so a refusal at any point leaves the old one as it was.
    public async Task<Outcome<StartOverResult>> StartOverAsync(string id, StartOverFlowInput input, CancellationToken cancellation)
    {
        var execution = await FindInVaultAsync(id, input.Vault, cancellation);

        if (execution is null)
            return StartOverFailure(NotInVault(id, input.Vault));

        if (execution.Status == FlowStatuses.Running && !input.CancelRunning)
            return StartOverFailure(Problem.Conflict($"Execution {id} is running; a re-run cancels it first. Confirm that to go on."));

        var flow = await db.Flows.AsNoTracking().SingleAsync(row => row.Id == execution.FlowId, cancellation);
        var saved = FlowJson.Parse(flow.Definition);
        var graph = FlowGraph.Of(saved);
        var run = await startOvers.OfAsync(execution, cancellation);
        var problem = run.Ok ? await StartOverProblemAsync(execution.Vault, run.Value, graph, cancellation) : run.Problem;

        if (problem is not null)
            return StartOverFailure(problem);

        var started = await ReplaceAsync(execution, flow, saved, graph, run.Value!, cancellation);

        if (!started.Ok)
            return StartOverFailure(started.Problem);

        // The start over has committed: the old execution's runs stop even when the caller drops before the new one is going.
        var warnings = await StopRunningStepsAsync(execution, CancellationToken.None);

        await GetGoingAsync(started.Value, graph, cancellation);

        return Outcome<StartOverResult>.Success(new StartOverResult(started.Value, warnings));
    }

    public async Task<Outcome<CancelResult>> CancelAsync(string id, string vault, CancellationToken cancellation)
    {
        var execution = await db.FlowExecutions.SingleOrDefaultAsync(row => row.Id == id && row.Vault == vault, cancellation);

        if (execution is null)
            return Outcome<CancelResult>.Failure(Problem.NotFound($"Execution {id} doesn't exist."));

        if (execution.Status != FlowStatuses.Running)
            return Outcome<CancelResult>.Failure(Problem.Conflict($"Execution {id} is already {execution.Status}."));

        FlowExecutionHistory.Add(db, id, execution.Status, FlowStatuses.Cancelled, FlowExecutionHistory.HumanActor);

        execution.Status = FlowStatuses.Cancelled;
        execution.FinishedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(cancellation);

        // The cancel has committed: a caller that drops now must not leave a stopped run's step blocked, so the rest runs to its own limits.
        var finishing = CancellationToken.None;

        await CancelWaitingTasksAsync(id, finishing);

        var stopped = await runStops.StopAsync(id, finishing);

        await CancelSettledTasksAsync(id, finishing);
        await CancelledExecutionItems.DismissAsync(db, id, FlowExecutionHistory.HumanActor, finishing);
        await PbiChanges.PublishAsync(db, bus, await FlowAdvancer.TargetPbiIdAsync(db, execution, finishing), FlowExecutionHistory.HumanActor, finishing);

        return Outcome<CancelResult>.Success(new CancelResult(execution, stopped.Warnings));
    }

    public async Task<FlowExecutionView> ViewAsync(FlowExecution row, CancellationToken cancellation, IReadOnlyList<string>? warnings = null)
    {
        var progress = await FlowSteps.ProgressAsync(db, row, cancellation);

        return new FlowExecutionView(row.Id, row.FlowId, row.FlowVersion, row.Vault, row.TargetKind, row.PbiId ?? row.TargetPbiId, row.ItemId, row.Status, row.Error, row.StartedAt, row.FinishedAt, FlowJson.Parse(row.Definition), progress.Steps, progress.Loops, row.StartedOverFrom, warnings?.ToList());
    }

    // Approval comes from the flow (FlowRunTargets.ApprovalOf, user decision 2026-11-09): it becomes the definition
    // copy's only one, so the engine's `node.Approval ?? flow approval` resolves to it whatever the saved flow and its nodes
    // still hold.
    private static FlowDefinitionInput WithRunApproval(FlowDefinitionInput definition, string approval)
    {
        return definition with { Approval = approval, Nodes = definition.Nodes.Select(node => node with { Approval = null }).ToList() };
    }

    // The execution row and the target task becoming the first agent's: one transaction, so a task that can't be taken leaves
    // no execution behind (inside the caller's transaction when there is one: a start over's). A new task, a task for a sync
    // event, or a start over's copy, is created in it too. Every execution is recorded as a task target.
    private async Task<FlowStart> StartAsync(Flow flow, FlowDefinitionInput saved, FlowTargetInput target, FlowGraph graph, TriggeredRun? triggered, StartedOver? startedOver, CancellationToken cancellation)
    {
        await using var ownTransaction = db.Database.CurrentTransaction is null ? await db.Database.BeginTransactionAsync(cancellation) : null;

        var (itemId, problem) = await TargetTaskIdAsync(flow, target, graph, triggered, startedOver, cancellation);

        if (problem is not null)
            return FlowStart.Failed(problem);

        var definition = WithRunApproval(saved, FlowRunTargets.ApprovalOf(flow));
        var runGraph = FlowGraph.Of(definition);
        var execution = await NewExecutionAsync(flow, FlowJson.Serialize(definition), itemId, triggered, startedOver, cancellation);
        var held = await guard.HoldAsync(execution, () => AddAsync(execution, startedOver is null && triggered is not null, cancellation), cancellation);

        if (held is not null)
            return FlowStart.Refused(held);

        var claim = await targets.ClaimAsync(execution, runGraph, runGraph.StartNodes[0], itemId!, cancellation);

        if (claim is not null)
            return FlowStart.Failed(claim);

        await FlowFollowUps.RetireAsync(db, execution, runGraph.StepNodes.Select(node => node.Kind!).Distinct().ToList(), itemId!, cancellation);

        if (ownTransaction is not null)
            await ownTransaction.CommitAsync(cancellation);

        return new FlowStart(Outcome<FlowExecution>.Success(execution));
    }

    private async Task<Problem?> AddAsync(FlowExecution execution, bool byTrigger, CancellationToken cancellation)
    {
        db.FlowExecutions.Add(execution);
        FlowExecutionHistory.Add(db, execution.Id, null, FlowStatuses.Running, byTrigger ? FlowAdvancer.Actor : FlowExecutionHistory.HumanActor);
        await db.SaveChangesAsync(cancellation);

        return null;
    }

    // The task the run is for: the target task, or a task created now (a new-task target, a sync event's, or a copy of the
    // old one for a start over).
    private async Task<(string? ItemId, Problem? Problem)> TargetTaskIdAsync(Flow flow, FlowTargetInput target, FlowGraph graph, TriggeredRun? triggered, StartedOver? startedOver, CancellationToken cancellation)
    {
        if (startedOver?.Copy is { } copy)
            return (await targets.CreateFirstTaskAsync(flow, copy, graph.StartNodes[0], startedOver.FromExecutionId, cancellation), null);

        if (triggered is null && target.Kind == FlowTargetKinds.Task)
            return (target.ItemId, null);

        var created = await targets.CreateTaskAsync(flow, target, graph.StartNodes[0], triggered, cancellation);

        return created.Ok ? (created.Value, null) : (null, created.Problem);
    }

    // A start over records the execution it began from and no sync event of its own (FlowTriggerText finds the event through it).
    // It holds its target task and that task's PBI (FlowTargetGuard), and keeps that PBI as its own, so its pages and lists name it.
    private async Task<FlowExecution> NewExecutionAsync(Flow flow, string definition, string? itemId, TriggeredRun? triggered, StartedOver? startedOver, CancellationToken cancellation)
    {
        var execution = new FlowExecution
        {
            Id = await ItemIds.NextGlobalAsync(db, IdPrefix, cancellation),
            FlowId = flow.Id,
            FlowVersion = flow.Version,
            Definition = definition,
            Vault = flow.Vault,
            TargetKind = FlowTargetKinds.Task,
            ItemId = itemId,
            TargetItemId = itemId,
            TriggerEventId = startedOver is null ? triggered?.EventId : null,
            StartedOverFrom = startedOver?.FromExecutionId,
            Status = FlowStatuses.Running,
            StartedAt = DateTime.UtcNow,
        };

        execution.TargetPbiId = await FlowAdvancer.TargetPbiIdAsync(db, execution, cancellation);
        execution.PbiId = execution.TargetPbiId;

        return execution;
    }

    // The first tasks are created and dispatched at once, and a claimed task goes to its agent as the tasks the engine creates do.
    private async Task GetGoingAsync(FlowExecution execution, FlowGraph graph, CancellationToken cancellation)
    {
        await advancer.AdvanceAsync(execution.Id, cancellation);
        await HandToFirstAgentAsync(execution, graph, cancellation);
    }

    private async Task HandToFirstAgentAsync(FlowExecution execution, FlowGraph graph, CancellationToken cancellation)
    {
        await bus.PublishAsync(new DispatchAgent(graph.StartNodes[0].Agent!));
        await PbiChanges.PublishAsync(db, bus, await FlowAdvancer.TargetPbiIdAsync(db, execution, cancellation), FlowAdvancer.Actor, cancellation);
    }

    private Task<Problem?> StartOverProblemAsync(string vault, StartOverRun run, FlowGraph graph, CancellationToken cancellation)
    {
        return run.Origin.Copy is { } copy ? targets.CopyProblemAsync(vault, copy, graph, cancellation) : targets.ProblemAsync(vault, run.Target, graph, run.PullRequest, cancellation);
    }

    // Ending the old execution, creating the new one and moving the bugs happen together or not at all.
    private async Task<Outcome<FlowExecution>> ReplaceAsync(FlowExecution old, Flow flow, FlowDefinitionInput saved, FlowGraph graph, StartOverRun run, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        var ending = await EndForStartOverAsync(old, cancellation);

        if (ending is not null)
            return Failure(ending);

        var started = (await StartAsync(flow, saved, run.Target, graph, run.PullRequest, await startOvers.WithBugsAsync(run.Origin, cancellation), cancellation)).Outcome;

        if (!started.Ok)
        {
            db.ChangeTracker.Clear();

            return started;
        }

        await Bugs.MoveExecutionAsync(db, old.Id, started.Value.Id, cancellation);
        await transaction.CommitAsync(cancellation);

        return started;
    }

    // The same conditional status update as a re-run takes, so the two can't interleave; once the row is locked, an execution
    // that already has a successor is refused. A running or failed execution ends as cancelled; a done or cancelled one keeps
    // its status. Its waiting tasks are cancelled in every case. Null when it ended; otherwise why not.
    private async Task<Problem?> EndForStartOverAsync(FlowExecution seen, CancellationToken cancellation)
    {
        var to = seen.Status is FlowStatuses.Running or FlowStatuses.Failed ? FlowStatuses.Cancelled : seen.Status;
        var ended = await db.Database.ExecuteSqlAsync($"update flow_execution set status = {to}, finished_at = coalesce(finished_at, now()) where id = {seen.Id} and status = {seen.Status}", cancellation);
        var problem = ended == 1 ? await SuccessorProblemAsync(seen.Id, cancellation) : ChangedProblem(seen.Id);

        if (problem is not null)
            return problem;

        if (to != seen.Status)
            FlowExecutionHistory.Add(db, seen.Id, seen.Status, to, FlowExecutionHistory.HumanActor);

        await CancelWaitingTasksAsync(seen.Id, cancellation);

        if (to == FlowStatuses.Cancelled)
            await CancelledExecutionItems.DismissAsync(db, seen.Id, FlowExecutionHistory.HumanActor, cancellation);

        return null;
    }

    private static Problem ChangedProblem(string id) => Problem.Conflict($"Execution {id} changed meanwhile (it is being continued or re-run, or was cancelled again); look at it again.");

    // An execution that was started over has a successor: it is not run again or started over a second time.
    private async Task<Problem?> SuccessorProblemAsync(string id, CancellationToken cancellation)
    {
        var successor = await db.FlowExecutions.AsNoTracking().Where(row => row.StartedOverFrom == id).OrderBy(row => row.Id).Select(row => row.Id).FirstOrDefaultAsync(cancellation);

        return successor is null ? null : Problem.Conflict($"{id} was re-run as {successor}; use {successor}.");
    }

    private async Task CancelWaitingTasksAsync(string executionId, CancellationToken cancellation)
    {
        var waiting = (await FlowExecutionTasks.LoadAllAsync(db, executionId, cancellation)).Where(IsWaitingAgentTask).ToList();

        foreach (var task in waiting)
            await ItemStatusChange.CancelIfWaitingAsync(db, task, FlowExecutionHistory.HumanActor, cancellation);

        await HandOffStarts.DismissHeldAsync(db, executionId, FlowExecutionHistory.HumanActor, cancellation);
    }

    // The stopped runs have kept what they have and blocked their tasks since the first pass read them, so the tasks are read again.
    // Always, also when no stop was needed: a run that ended by itself meanwhile has left its task open or blocked all the same.
    private async Task CancelSettledTasksAsync(string executionId, CancellationToken cancellation)
    {
        db.ChangeTracker.Clear();
        await CancelWaitingTasksAsync(executionId, cancellation);
    }

    private static bool IsWaitingAgentTask(LocalItem task) => AgentStages.IsAgentTask(task.Assignee) && Waiting.Contains(task.Status) && task.Kind != ItemKinds.ResearchResult;

    // A run in progress ends at once (its task is blocked and nothing continues it: the execution is over). The start over has
    // committed by now, so a runner that can't be reached, or times out, leaves the run to finish by itself and the answer says so.
    private async Task<List<string>> StopRunningStepsAsync(FlowExecution old, CancellationToken cancellation)
    {
        var running = (await FlowExecutionTasks.LoadAllAsync(db, old.Id, cancellation)).Where(FlowRunStops.IsRunning).ToList();
        var warnings = new List<string>();

        foreach (var task in running)
            warnings.AddRange(await StopAsync(task.Id, cancellation));

        await PbiChanges.PublishAsync(db, bus, await FlowAdvancer.TargetPbiIdAsync(db, old, cancellation), FlowExecutionHistory.HumanActor, cancellation);

        return warnings;
    }

    private async Task<List<string>> StopAsync(string taskId, CancellationToken cancellation)
    {
        try
        {
            await runner.StopAsync(taskId, cancellation);

            return [];
        }
        catch (Exception error) when (error.IsRunnerFailure(cancellation))
        {
            logger.LogWarning(error, "re-run: the runner didn't stop {Task}; its run finishes by itself", taskId);

            return [$"The runner didn't stop {taskId} ({error.Message}); its run finishes by itself, and the old execution places nothing more."];
        }
    }

    private static Outcome<StartOverResult> StartOverFailure(Problem problem) => Outcome<StartOverResult>.Failure(problem);

    private Task<FlowExecution?> FindInVaultAsync(string id, string vault, CancellationToken cancellation)
    {
        return db.FlowExecutions.AsNoTracking().SingleOrDefaultAsync(row => row.Id == id && row.Vault == vault, cancellation);
    }

    private static Problem NotInVault(string id, string vault) => Problem.NotFound($"Execution {id} isn't in vault {vault}.");

    // A done execution continues the steps the caller names; the others reopen what stopped them (a running one only its blocked steps,
    // FlowContinueSteps), so naming steps there is a mistake.
    private static Problem? RerunProblem(FlowExecution execution, IReadOnlyList<string> nodeIds)
    {
        if (execution.Status == FlowStatuses.Done && nodeIds.Count == 0)
            return Problem.Invalid($"Execution {execution.Id} is done: name the steps to continue (nodeIds).");

        return execution.Status != FlowStatuses.Done && nodeIds.Count > 0 ? Problem.Invalid($"Execution {execution.Id} is {execution.Status}: it continues its stopped steps by itself, so nodeIds is for a done execution only.") : null;
    }

    // A later flow start can take an execution's target task (FlowRunTargets.ClaimAsync): re-running the old execution would find none
    // of its steps, and a failed or cancelled one would make a new first task.
    private async Task<Problem?> MovedTargetProblemAsync(FlowExecution execution, CancellationToken cancellation)
    {
        var movedTo = await db.LocalItems.AsNoTracking().Where(item => item.Id == execution.TargetItemId && item.FlowExecutionId != null && item.FlowExecutionId != execution.Id).Select(item => item.FlowExecutionId).SingleOrDefaultAsync(cancellation);

        return movedTo is null ? null : Problem.Conflict($"Execution {execution.Id}'s task {execution.TargetItemId} moved to {movedTo}: use Re-run (it copies the task) or run {movedTo}.");
    }

    private async Task<Outcome<FlowExecution>> ReopenStepsAsync(FlowExecution seen, RerunFlowExecutionInput input, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        var claim = await ClaimForRerunAsync(seen, cancellation);

        if (claim is not null)
            return Failure(claim);

        var steps = await StepsToReopenAsync(seen, input, cancellation);

        if (!steps.Ok)
            return Failure(steps.Problem);

        foreach (var task in steps.Value)
            await ReopenStepAsync(seen, task, input.StartOver, cancellation);

        if (seen.Status != FlowStatuses.Running)
            FlowExecutionHistory.Add(db, seen.Id, seen.Status, FlowStatuses.Running, FlowExecutionHistory.HumanActor);

        await db.SaveChangesAsync(cancellation);
        await transaction.CommitAsync(cancellation);

        return Outcome<FlowExecution>.Success(seen);
    }

    private async Task ReopenStepAsync(FlowExecution seen, LocalItem task, bool startOver, CancellationToken cancellation)
    {
        await TaskRerun.ReopenAsync(db, task, startOver, cancellation);
        await FlowFollowUps.RetireAsync(db, seen, [task.Kind], task.Id, cancellation);
    }

    // Tracked, since TaskRerun changes them: the steps the caller named for a done execution, the blocked ones for a running one, the stopped ones for the others.
    private async Task<Outcome<List<LocalItem>>> StepsToReopenAsync(FlowExecution seen, RerunFlowExecutionInput input, CancellationToken cancellation)
    {
        var graph = FlowGraph.Of(FlowJson.Parse(seen.Definition));
        var tasks = await FlowExecutionTasks.LoadAsync(db, seen, graph, cancellation);

        if (seen.Status == FlowStatuses.Running)
            return await FlowContinueSteps.BlockedOfAsync(db, seen.Id, tasks, cancellation);

        return seen.Status == FlowStatuses.Done ? FlowRerunSteps.ChosenOf(graph, tasks, input.NodeIds ?? []) : FlowRerunSteps.StoppedOf(graph, tasks);
    }

    // Only the execution still in the state the caller saw is taken, and only while no other execution is active on its target
    // (FlowTargetGuard): the update waits for a re-run or start over in progress and then finds the status changed. Null when it
    // is taken; otherwise why not (another execution holds the target, it changed, or it was already started over).
    private async Task<Problem?> ClaimForRerunAsync(FlowExecution seen, CancellationToken cancellation)
    {
        var refusal = await guard.HoldAsync(seen, () => SetRunningAsync(seen, cancellation), cancellation);

        return refusal?.Problem;
    }

    private async Task<Problem?> SetRunningAsync(FlowExecution seen, CancellationToken cancellation)
    {
        var claimed = await db.Database.ExecuteSqlAsync($"update flow_execution set status = {FlowStatuses.Running}, error = null, finished_at = null where id = {seen.Id} and status = {seen.Status}", cancellation);

        return claimed == 1 ? await SuccessorProblemAsync(seen.Id, cancellation) : ChangedProblem(seen.Id);
    }

    private static Outcome<FlowExecution> Failure(Problem problem) => Outcome<FlowExecution>.Failure(problem);
}
