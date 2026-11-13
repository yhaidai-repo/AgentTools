using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Flows.Models;

namespace PowerLoom.Features.Flows.Engine;

// The run config a flow sets on a node's task (PowerLoom Flow, I2): the node's approval override, else the flow's mode,
// else ask. The node's calls (its outgoing required, then optional, edges) and the kinds of its required predecessors (a
// node may always hand work back to a step before it) are what its run may create, replacing its agent's canAssign (a
// person can always be asked); its required calls are what it must hand off to itself, since the engine no longer creates
// the next task (user decision 2026-11-08). A node in a loop also records its round; in the last round the loop's decider
// loses the call back into the entry, so it can only hand on or stop (commitCreatedTasks refuses the hand-back too).
// packages/core flowRunConfig.ts mirrors it for the tasks agents create.
public static class FlowRunConfig
{
    public static RunConfig Of(FlowGraph graph, FlowNodeInput node, int round = 1)
    {
        var loop = graph.LoopOf(node.Id);
        var approval = node.Approval ?? graph.Approval ?? RunConfigs.Ask;
        var required = graph.RequiredKinds(node.Id).ToList();

        if (loop is null)
            return new RunConfig(approval, CreatableKinds(graph, node), required);

        var decider = loop.Decider == node.Id;
        var kinds = decider && round >= loop.Max ? WithoutHandBack(CreatableKinds(graph, node), graph, loop) : CreatableKinds(graph, node);

        return new RunConfig(approval, kinds, required, new RunConfigLoop(round, loop.Max, decider));
    }

    private static List<string> CreatableKinds(FlowGraph graph, FlowNodeInput node)
    {
        var handedBack = graph.RequiredPredecessors(node.Id).Select(predecessor => predecessor.Kind!);

        return graph.RequiredKinds(node.Id).Concat(graph.OptionalKinds(node.Id)).Concat(handedBack).Distinct(StringComparer.Ordinal).ToList();
    }

    private static List<string> WithoutHandBack(List<string> kinds, FlowGraph graph, FlowLoop loop)
    {
        return kinds.Where(kind => kind != graph.Node(loop.Entry)!.Kind).ToList();
    }
}
