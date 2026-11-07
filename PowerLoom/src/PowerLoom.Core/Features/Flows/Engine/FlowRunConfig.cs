using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Flows.Models;

namespace PowerLoom.Features.Flows.Engine;

// The run config a flow sets on a node's task (PowerLoom Flow, I2): the node's approval override, else the flow's mode,
// else ask; the task kinds its optional edges reach, and the kinds of its required predecessors (a node may always hand
// work back to a step before it), are what its run may create (a person can always be asked); a required edge out of the
// node means the engine creates the next task, not the run.
public static class FlowRunConfig
{
    public static RunConfig Of(FlowGraph graph, FlowNodeInput node)
    {
        return new RunConfig(node.Approval ?? graph.Approval ?? RunConfigs.Ask, CreatableKinds(graph, node), graph.HasRequiredSuccessor(node.Id) ? RunConfigs.NextStepFlow : RunConfigs.NextStepAgent);
    }

    private static List<string> CreatableKinds(FlowGraph graph, FlowNodeInput node)
    {
        var handedBack = graph.RequiredPredecessors(node.Id).Select(predecessor => predecessor.Kind!);

        return graph.OptionalKinds(node.Id).Concat(handedBack).Distinct(StringComparer.Ordinal).ToList();
    }
}
