using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Flows.Engine;

// How far each loop of an execution has gone, from the node tasks the database holds (their round is in their key and data), so
// nothing is counted in memory: the round is the highest one any of the loop's nodes has a task for. A loop has ended once every one
// of its tasks is Done: in its last round that is the limit ("loop limit reached"; the deciding agent could only hand on or stop),
// before it the agents stopped looping. A cancelled or failed task, or one still open, gives no stop reason.
// packages/core flowSteps.ts (flowLoopRoundsOf) mirrors it for the Flow app's reads.
public static class FlowLoopRounds
{
    public static List<FlowLoopView> Of(FlowGraph graph, FlowExecutionTasks tasks)
    {
        return graph.Loops.Select(loop => ViewOf(loop, loop.Nodes.SelectMany(tasks.RoundTasksOf).ToList())).ToList();
    }

    private static FlowLoopView ViewOf(FlowLoop loop, List<RoundTask> loopTasks)
    {
        var round = loopTasks.Count == 0 ? 0 : loopTasks.Max(task => task.Round);

        return new FlowLoopView(loop.Entry, loop.Nodes, loop.ClosingEdge, round, loop.Max, StopReasonOf(loop, round, loopTasks));
    }

    private static string? StopReasonOf(FlowLoop loop, int round, List<RoundTask> loopTasks)
    {
        if (loopTasks.Count == 0 || loopTasks.Any(task => task.Task.Status != ItemStatus.Done))
            return null;

        return round >= loop.Max ? FlowLoopStops.LimitReached : FlowLoopStops.Exited;
    }
}
