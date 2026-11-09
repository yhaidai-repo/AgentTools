using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Agents.Dispatch;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Features.Tasks;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using Wolverine;

namespace PowerLoom.Features.Flows;

// A flow's executions: started here with the definition as it is now (a task target becomes the first agent's task in the
// same transaction; the engine creates the other first nodes' tasks at once and the rest as their predecessors finish:
// FlowAdvancer), cancelled by the user (its waiting agent tasks with it; a running one finishes its run first, as a
// person's cancel works today).
public sealed class FlowExecutions(PowerLoomDbContext db, FlowAdvancer advancer, FlowRunTargets targets, IMessageBus bus)
{
    private const string IdPrefix = "FX";
    private const string CancelActor = "human";

    private static readonly ItemStatus[] Waiting = [ItemStatus.Open, ItemStatus.Blocked];

    public Task<Outcome<FlowExecution>> RunAsync(string flowId, RunFlowInput input, CancellationToken cancellation) => RunAsync(flowId, input, null, cancellation);

    // `triggered`: the sync event the run is for (FlowTriggerRuns); its executions carry the event's id.
    public async Task<Outcome<FlowExecution>> RunAsync(string flowId, RunFlowInput input, TriggeredRun? triggered, CancellationToken cancellation)
    {
        var flow = await db.Flows.AsNoTracking().SingleOrDefaultAsync(row => row.Id == flowId && row.Vault == input.Vault, cancellation);

        if (flow is null)
            return Failure(Problem.NotFound($"Flow {flowId} isn't in vault {input.Vault}."));

        var saved = FlowJson.Parse(flow.Definition);
        var graph = FlowGraph.Of(saved);
        var problem = await targets.ProblemAsync(input.Vault, input.Target, graph, triggered, cancellation);

        if (problem is not null)
            return Failure(problem);

        var started = await StartAsync(flow, saved, input.Target, graph, triggered, cancellation);

        if (!started.Ok)
            return started;

        await advancer.AdvanceAsync(started.Value.Id, cancellation);
        await HandToFirstAgentAsync(started.Value, graph, cancellation);

        return started;
    }

    public async Task<Outcome<FlowExecution>> CancelAsync(string id, CancellationToken cancellation)
    {
        var execution = await db.FlowExecutions.SingleOrDefaultAsync(row => row.Id == id, cancellation);

        if (execution is null)
            return Failure(Problem.NotFound($"Execution {id} doesn't exist."));

        if (execution.Status != FlowStatuses.Running)
            return Failure(Problem.Conflict($"Execution {id} is already {execution.Status}."));

        execution.Status = FlowStatuses.Cancelled;
        execution.FinishedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(cancellation);

        foreach (var task in await FlowExecutionTasks.LoadAllAsync(db, id, cancellation))
        {
            if (AgentStages.IsAgentTask(task.Assignee) && Waiting.Contains(task.Status) && task.Kind != ItemKinds.ResearchResult)
                await ItemStatusChange.SetAsync(db, task, ItemStatus.Cancelled, CancelActor, null, cancellation);
        }

        await PbiChanges.PublishAsync(db, bus, await FlowAdvancer.TargetPbiIdAsync(db, execution, cancellation), CancelActor, cancellation);

        return Outcome<FlowExecution>.Success(execution);
    }

    public async Task<FlowExecutionView> ViewAsync(FlowExecution row, CancellationToken cancellation)
    {
        var steps = await FlowSteps.ComputeAsync(db, row, cancellation);

        return new FlowExecutionView(row.Id, row.FlowId, row.FlowVersion, row.Vault, row.TargetKind, row.PbiId, row.ItemId, row.Status, row.Error, row.StartedAt, row.FinishedAt, FlowJson.Parse(row.Definition), steps);
    }

    // Approval comes from the flow (FlowRunTargets.ApprovalOf, user decision 2026-11-09): it becomes the definition
    // copy's only one, so the engine's `node.Approval ?? flow approval` resolves to it whatever the saved flow and its nodes
    // still hold.
    private static FlowDefinitionInput WithRunApproval(FlowDefinitionInput definition, string approval)
    {
        return definition with { Approval = approval, Nodes = definition.Nodes.Select(node => node with { Approval = null }).ToList() };
    }

    // The execution row and, for a task target, the task becoming the first agent's: one transaction, so a task that
    // can't be taken leaves no execution behind. A new task is created in it too, and is recorded as a task target. The
    // run's approval is read from that task once it exists.
    private async Task<Outcome<FlowExecution>> StartAsync(Flow flow, FlowDefinitionInput saved, FlowTargetInput target, FlowGraph graph, TriggeredRun? triggered, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        var (itemId, problem) = await TargetTaskIdAsync(flow.Vault, target, graph, triggered, cancellation);

        if (problem is not null)
            return Failure(problem);

        var definition = WithRunApproval(saved, FlowRunTargets.ApprovalOf(flow));
        var runGraph = FlowGraph.Of(definition);
        var execution = await NewExecutionAsync(flow, FlowJson.Serialize(definition), target, itemId, triggered, cancellation);

        db.FlowExecutions.Add(execution);
        await db.SaveChangesAsync(cancellation);

        var claim = itemId is null ? null : await targets.ClaimAsync(execution, runGraph, runGraph.StartNodes[0], itemId, cancellation);

        if (claim is not null)
            return Failure(claim);

        await transaction.CommitAsync(cancellation);

        return Outcome<FlowExecution>.Success(execution);
    }

    // The task the run is for: the target task, a task created now for a new-task target, none for a PBI.
    private async Task<(string? ItemId, Problem? Problem)> TargetTaskIdAsync(string vault, FlowTargetInput target, FlowGraph graph, TriggeredRun? triggered, CancellationToken cancellation)
    {
        if (triggered is not { IsPullRequest: true } && target.Kind != FlowTargetKinds.NewTask)
            return (target.Kind == FlowTargetKinds.Task ? target.ItemId : null, null);

        var created = await targets.CreateTaskAsync(vault, target, graph.StartNodes[0], triggered, cancellation);

        return created.Ok ? (created.Value, null) : (null, created.Problem);
    }

    private async Task<FlowExecution> NewExecutionAsync(Flow flow, string definition, FlowTargetInput target, string? itemId, TriggeredRun? triggered, CancellationToken cancellation)
    {
        return new FlowExecution
        {
            Id = await ItemIds.NextGlobalAsync(db, IdPrefix, cancellation),
            FlowId = flow.Id,
            FlowVersion = flow.Version,
            Definition = definition,
            Vault = flow.Vault,
            TargetKind = itemId is null ? FlowTargetKinds.Pbi : FlowTargetKinds.Task,
            PbiId = target.Kind == FlowTargetKinds.Pbi ? target.PbiId : null,
            ItemId = itemId,
            TriggerEventId = triggered?.EventId,
            Status = FlowStatuses.Running,
            StartedAt = DateTime.UtcNow,
        };
    }

    // The claimed task is dispatched to its agent at once, as the tasks the engine creates are.
    private async Task HandToFirstAgentAsync(FlowExecution execution, FlowGraph graph, CancellationToken cancellation)
    {
        if (execution.ItemId is null)
            return;

        await bus.PublishAsync(new DispatchAgent(graph.StartNodes[0].Agent!));
        await PbiChanges.PublishAsync(db, bus, await FlowAdvancer.TargetPbiIdAsync(db, execution, cancellation), FlowAdvancer.Actor, cancellation);
    }

    private static Outcome<FlowExecution> Failure(Problem problem) => Outcome<FlowExecution>.Failure(problem);
}
