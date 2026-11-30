using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Flows.Engine;

// Which node tasks of an execution a re-run reopens (TaskRerun does the reopening). A failed or cancelled execution
// reopens the steps that stopped it or wait for a person: cancelled or dismissed, failed (open again after a failed run)
// or blocked; its done steps stay done, and with none of them stopped it just resumes. The advancer fails an execution on
// a step's cancelled, dismissed or deleted engine task (not a worker's), so one of those that can't be reopened refuses the re-run: it
// would fail again at once. A done execution reopens exactly the steps the caller names; a step of a loop only when it is the one that closes the
// loop (a done loop resumes there: any other step's successor in its round is done already, so the loop would not go on).
public static class FlowRerunSteps
{
    private static readonly ItemStatus[] Stopped = [ItemStatus.Cancelled, ItemStatus.Dismissed];
    private static readonly ItemStatus[] Failing = [ItemStatus.Cancelled, ItemStatus.Dismissed, ItemStatus.Deleted];
    private static readonly KebabCaseNameTranslator Labels = new();

    public static Outcome<List<LocalItem>> StoppedOf(FlowGraph graph, FlowExecutionTasks tasks)
    {
        var stuck = graph.StepNodes.Select(node => tasks.Of(node.Id)).OfType<LocalItem>().Where(tasks.IsEngineTask).FirstOrDefault(task => Failing.Contains(task.Status) && !CanReopen(task));

        if (stuck is not null)
            return Failure(Problem.Conflict($"Step \"{stuck.Title}\" ({stuck.Id}) is {Labels.TranslateMemberName(stuck.Status.ToString())} and can't be reopened, so the execution would fail again at once; re-run it instead."));

        return Outcome<List<LocalItem>>.Success(tasks.ByNode.Values.Where(NeedsRerun).ToList());
    }

    public static Outcome<List<LocalItem>> ChosenOf(FlowGraph graph, FlowExecutionTasks tasks, IReadOnlyList<string> nodeIds)
    {
        var steps = nodeIds.Distinct().Select(nodeId => ChosenStep(graph, tasks, nodeId)).ToList();
        var refused = steps.FirstOrDefault(step => !step.Ok);

        return refused is null ? Outcome<List<LocalItem>>.Success(steps.Select(step => step.Value!).ToList()) : Failure(refused.Problem!);
    }

    private static Outcome<LocalItem> ChosenStep(FlowGraph graph, FlowExecutionTasks tasks, string nodeId)
    {
        if (graph.AgentNodes.All(node => node.Id != nodeId))
            return Outcome<LocalItem>.Failure(Problem.Invalid($"The execution has no step \"{nodeId}\"."));

        var task = tasks.Of(nodeId);

        if (task is null)
            return Outcome<LocalItem>.Failure(Problem.Conflict($"Step \"{nodeId}\" has no task to continue (it was skipped)."));

        if (graph.LoopOf(nodeId) is { } loop && loop.Decider != nodeId)
            return Outcome<LocalItem>.Failure(Problem.Conflict($"Step \"{nodeId}\" is part of a loop, and a done loop resumes at the step that closes it: continue \"{loop.Decider}\" (it can hand back for another round if the loop has one left)."));

        return CanReopen(task) ? Outcome<LocalItem>.Success(task) : Outcome<LocalItem>.Failure(Problem.Conflict($"Step \"{nodeId}\" ({task.Id}) is {Labels.TranslateMemberName(task.Status.ToString())}; only a done, cancelled, failed or blocked step can be continued."));
    }

    private static bool NeedsRerun(LocalItem task) => task.Status != ItemStatus.Done && CanReopen(task);

    private static bool CanReopen(LocalItem task) => TaskRerun.IsAgentTask(task) && (Stopped.Contains(task.Status) || TaskRerun.IsRerunnable(task));

    private static Outcome<List<LocalItem>> Failure(Problem problem) => Outcome<List<LocalItem>>.Failure(problem);
}
