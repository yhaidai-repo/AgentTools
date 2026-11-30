using PowerLoom.Domain.Pbis;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Flows.Engine;

// One step per agent node of the snapshot, in the definition's order, from the execution's tasks: the node's task (its latest
// round's, for a node in a loop) with its status and how many runs it took; "pending" while the execution runs and the task
// doesn't exist yet, "skipped" once the execution finished without one, and from the start for a worker of an orchestrated flow
// (the execution doesn't wait for it). A node only optional calls lead to, whose callers are all done without having called it, is
// "optional-not-called" while the execution runs: nothing is going to start it (user decision 2026-11-30). The rounds of each loop come from the same tasks
// (packages/core's flowStepsOf and flowLoopRoundsOf mirror this for the Flow app's reads).
public static class FlowSteps
{
    public const string Pending = "pending";
    public const string Skipped = "skipped";
    public const string OptionalNotCalled = "optional-not-called";

    private static readonly KebabCaseNameTranslator Labels = new();

    public static async Task<FlowProgress> ProgressAsync(PowerLoomDbContext db, FlowExecution execution, CancellationToken cancellation)
    {
        var definition = FlowJson.Parse(execution.Definition);
        var graph = FlowGraph.Of(definition);
        var tasks = await FlowExecutionTasks.LoadAsync(db, execution, graph, cancellation);
        var runs = await FlowExecutionTasks.RunCountsAsync(db, tasks.ByNode.Values.Select(task => task.Id), cancellation);
        var steps = definition.Nodes.Where(node => node.Type == FlowNodeTypes.Agent).Select(node => StepOf(execution, node, tasks, runs, graph)).ToList();

        return new FlowProgress(steps, FlowLoopRounds.Of(graph, tasks));
    }

    public static async Task<List<FlowStepView>> ComputeAsync(PowerLoomDbContext db, FlowExecution execution, CancellationToken cancellation) => (await ProgressAsync(db, execution, cancellation)).Steps;

    private static string UntaskedStatusOf(FlowExecution execution, FlowNodeInput node, FlowExecutionTasks tasks, FlowGraph graph)
    {
        if (execution.Status != FlowStatuses.Running || graph.IsWorker(node.Id))
            return Skipped;

        return IsOptionalNotCalled(node, tasks, graph) ? OptionalNotCalled : Pending;
    }

    // packages/core's flowStepsOf mirrors it.
    private static bool IsOptionalNotCalled(FlowNodeInput node, FlowExecutionTasks tasks, FlowGraph graph)
    {
        var callers = graph.OptionalPredecessors(node.Id);

        return graph.IsOptionalOnly(node.Id) && callers.Count > 0 && callers.All(caller => tasks.Of(caller.Id)?.Status == ItemStatus.Done);
    }

    // The pinned agent; a task for any agent of its kind shows the node's.
    private static string? AgentOf(LocalItem task) => task.Assignee == AgentStages.AnyAgent ? null : AgentStages.AgentIdOf(task.Assignee);

    private static FlowStepView StepOf(FlowExecution execution, FlowNodeInput node, FlowExecutionTasks tasks, Dictionary<string, int> runs, FlowGraph graph)
    {
        var task = tasks.Of(node.Id);

        if (task is null)
            return new FlowStepView(node.Id, null, UntaskedStatusOf(execution, node, tasks, graph), 0, node.Agent ?? "", node.Kind ?? "");

        var round = graph.LoopOf(node.Id) is null ? (int?)null : FlowTaskData.RoundOf(task.Data);

        return new FlowStepView(node.Id, task.Id, Labels.TranslateMemberName(task.Status.ToString()), runs.GetValueOrDefault(task.Id), AgentOf(task) ?? node.Agent ?? "", task.Kind, round);
    }
}
