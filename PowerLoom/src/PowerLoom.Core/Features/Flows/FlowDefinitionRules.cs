using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Infrastructure.AgentConfig;
using PowerLoom.Infrastructure.AgentConfig.Models;

namespace PowerLoom.Features.Flows;

// What a definition must satisfy before it is saved; the same rules as the TypeScript schema (flowDefinitionSchema),
// plus the one only the backend can check: an agent node's kind is one its agent handles.
public static class FlowDefinitionRules
{
    public static Problem? Check(FlowDefinitionInput definition, string? trigger = null, string approval = RunConfigs.Ask)
    {
        return NodesProblem(definition.Nodes) ?? ApprovalProblem(definition) ?? EdgesProblem(definition) ?? EdgeSettingsProblem(definition) ?? KindProblem(definition) ?? TriggerProblem(definition, trigger) ?? FlowApprovalProblem(approval);
    }

    public static async Task<Problem?> CheckAgentsAsync(FlowDefinitionInput definition, AgentConfigReader agents, CancellationToken cancellation)
    {
        var known = new Dictionary<string, AgentSummary?>();

        foreach (var node in definition.Nodes.Where(node => node.Type == FlowNodeTypes.Agent))
        {
            if (!known.TryGetValue(node.Agent!, out var agent))
                known[node.Agent!] = agent = await agents.ReadAsync(node.Agent!, cancellation);

            if (agent is null)
                return Problem.Invalid($"Node \"{node.Id}\": agent \"{node.Agent}\" is not configured.");

            if (!agent.Handles.Contains(node.Kind!))
                return Problem.Invalid($"Node \"{node.Id}\": agent \"{node.Agent}\" doesn't handle \"{node.Kind}\" (it handles: {Listed(agent.Handles)}).");
        }

        return null;
    }

    // The flow's own approval mode (its `approval` setting, the one every execution uses): ask or auto.
    private static Problem? FlowApprovalProblem(string approval)
    {
        return RunConfigs.IsApproval(approval) ? null : Problem.Invalid($"Approval \"{approval}\" isn't \"{RunConfigs.Ask}\" or \"{RunConfigs.Auto}\".");
    }

    // The definition's old approval mode and each node's own: ask or auto (the TypeScript schema's enum). Both are kept only for flows
    // saved with them; they decide nothing now (FlowApprovalProblem).
    private static Problem? ApprovalProblem(FlowDefinitionInput definition)
    {
        if (definition.Approval is not null && !RunConfigs.IsApproval(definition.Approval))
            return Problem.Invalid($"Approval \"{definition.Approval}\" isn't \"{RunConfigs.Ask}\" or \"{RunConfigs.Auto}\".");

        var node = definition.Nodes.FirstOrDefault(candidate => candidate.Approval is not null && !RunConfigs.IsApproval(candidate.Approval));

        return node is null ? null : Problem.Invalid($"Node \"{node.Id}\": approval \"{node.Approval}\" isn't \"{RunConfigs.Ask}\" or \"{RunConfigs.Auto}\".");
    }

    private static Problem? NodesProblem(List<FlowNodeInput> nodes)
    {
        var ids = new HashSet<string>();

        foreach (var node in nodes)
        {
            if (string.IsNullOrWhiteSpace(node.Id))
                return Problem.Invalid("Every node needs an id.");

            if (!ids.Add(node.Id))
                return Problem.Invalid($"Node id \"{node.Id}\" is used twice.");

            var problem = AgentNodeProblem(node);

            if (problem is not null)
                return problem;
        }

        return nodes.Count == 0 ? Problem.Invalid("A flow needs at least one agent node.") : null;
    }

    private static Problem? AgentNodeProblem(FlowNodeInput node)
    {
        if (node.Type != FlowNodeTypes.Agent)
            return Problem.Invalid($"Node \"{node.Id}\": type \"{node.Type}\" isn't \"{FlowNodeTypes.Agent}\".");

        if (string.IsNullOrWhiteSpace(node.Agent))
            return Problem.Invalid($"Node \"{node.Id}\" needs an agent.");

        if (string.IsNullOrWhiteSpace(node.Kind))
            return Problem.Invalid($"Node \"{node.Id}\" needs a task kind.");

        if (string.IsNullOrWhiteSpace(node.Title))
            return Problem.Invalid($"Node \"{node.Id}\" needs a title.");

        return node.Runs is < 1 ? Problem.Invalid($"Node \"{node.Id}\": runs is at least 1.") : null;
    }

    private static Problem? EdgesProblem(FlowDefinitionInput definition)
    {
        var nodes = definition.Nodes.Select(node => node.Id).ToHashSet();
        var ids = new HashSet<string>();

        foreach (var edge in definition.Edges)
        {
            if (string.IsNullOrWhiteSpace(edge.Id))
                return Problem.Invalid("Every edge needs an id.");

            if (!ids.Add(edge.Id))
                return Problem.Invalid($"Edge id \"{edge.Id}\" is used twice.");

            if (edge.Kind is not (FlowEdgeKinds.Required or FlowEdgeKinds.Optional))
                return Problem.Invalid($"Edge \"{edge.Id}\": kind \"{edge.Kind}\" isn't \"{FlowEdgeKinds.Required}\" or \"{FlowEdgeKinds.Optional}\".");

            if (!nodes.Contains(edge.From) || !nodes.Contains(edge.To))
                return Problem.Invalid($"Edge \"{edge.Id}\" goes from \"{edge.From}\" to \"{edge.To}\", but there is no such node.");

            if (edge.From == edge.To)
                return Problem.Invalid($"Edge \"{edge.Id}\" connects \"{edge.From}\" to itself.");
        }

        return null;
    }

    // An edge's limits, each checked when it is given (left out, its default applies): at least one call, a known mode and approval.
    private static Problem? EdgeSettingsProblem(FlowDefinitionInput definition)
    {
        return definition.Edges.Select(EdgeSettingProblem).FirstOrDefault(problem => problem is not null);
    }

    private static Problem? EdgeSettingProblem(FlowEdgeInput edge)
    {
        if (edge.MaxCalls is < 1)
        {
            return Problem.Invalid($"Edge \"{edge.Id}\": maxCalls is at least 1.");
        }

        if (edge.Mode is not (null or FlowWorkerModes.Live or FlowWorkerModes.Task))
        {
            return Problem.Invalid($"Edge \"{edge.Id}\": mode \"{edge.Mode}\" isn't \"{FlowWorkerModes.Live}\" or \"{FlowWorkerModes.Task}\".");
        }

        return edge.Approval is null || RunConfigs.IsApproval(edge.Approval) ? null : Problem.Invalid($"Edge \"{edge.Id}\": approval \"{edge.Approval}\" isn't \"{RunConfigs.Ask}\" or \"{RunConfigs.Auto}\".");
    }

    // The edges of a fixed flow (a definition without a kind included) are the order of its nodes, so the order rules apply; the edges
    // of an orchestrated flow are what its entry node may call, so only the entry rules do. Any other kind is refused, never read as fixed.
    private static Problem? KindProblem(FlowDefinitionInput definition)
    {
        return definition.Kind switch
        {
            null or FlowKinds.Fixed => RequiredCycleProblem(definition) ?? LoopsProblem(definition) ?? OptionalOnlySourceProblem(definition),
            FlowKinds.Orchestrated => EntryProblem(definition),
            _ => Problem.Invalid($"Kind \"{definition.Kind}\" isn't \"{FlowKinds.Fixed}\" or \"{FlowKinds.Orchestrated}\"."),
        };
    }

    // An orchestrated flow starts with its one entry node (the Coordinator) and nothing calls it; any other node, connected or not, is a
    // worker it may call through an edge.
    private static Problem? EntryProblem(FlowDefinitionInput definition)
    {
        var entries = definition.Nodes.Where(node => node.Entry == true).Select(node => node.Id).ToList();

        if (entries.Count == 0)
        {
            return Problem.Invalid("An orchestrated flow needs an entry node (its Coordinator): mark one node as the entry.");
        }

        if (entries.Count > 1)
        {
            return Problem.Invalid($"An orchestrated flow has exactly one entry node, but {entries.Count} are marked: {string.Join(", ", entries.Select(id => $"\"{id}\""))}.");
        }

        var into = definition.Edges.FirstOrDefault(edge => edge.To == entries[0]);

        return into is null ? null : Problem.Invalid($"Edge \"{into.Id}\" leads into the entry node \"{entries[0]}\"; nothing calls the entry of an orchestrated flow.");
    }

    // A required cycle would wait for itself forever; optional edges only say what an agent may create.
    private static Problem? RequiredCycleProblem(FlowDefinitionInput definition)
    {
        var next = definition.Edges.Where(edge => edge.Kind == FlowEdgeKinds.Required).ToLookup(edge => edge.From, edge => edge.To);
        var finished = new HashSet<string>();
        var path = new HashSet<string>();

        foreach (var node in definition.Nodes)
        {
            var cycle = CycleFrom(node.Id, next, finished, path);

            if (cycle is not null)
                return Problem.Invalid($"Required edges form a cycle through \"{cycle}\".");
        }

        return null;
    }

    // A cycle of calls is a loop (FlowLoops): one circle with one way in, closed by an optional call, with a maximum number of rounds.
    private static Problem? LoopsProblem(FlowDefinitionInput definition) => FlowLoops.Of(definition).Problem;

    // The engine never creates the task of a node that only optional edges lead into, so a required edge out of it would
    // wait for a task that may never exist.
    private static Problem? OptionalOnlySourceProblem(FlowDefinitionInput definition)
    {
        var graph = FlowGraph.Of(definition);
        var edge = definition.Edges.FirstOrDefault(candidate => candidate.Kind == FlowEdgeKinds.Required && graph.IsOptionalOnly(candidate.From));

        return edge is null ? null : Problem.Invalid($"Edge \"{edge.Id}\": \"{edge.To}\" can't wait for \"{edge.From}\", which only optional edges lead into (its task may never be created).");
    }

    // A flow a sync event starts hands the event to its start nodes (the tasks the execution begins with), so it needs one.
    private static Problem? TriggerProblem(FlowDefinitionInput definition, string? trigger)
    {
        if (trigger is null)
            return null;

        if (!FlowTriggers.IsKnown(trigger))
            return Problem.Invalid($"Trigger \"{trigger}\" isn't one of: {string.Join(", ", FlowTriggers.All)}.");

        return FlowGraph.Of(definition).StartNodes.Count == 0 ? Problem.Invalid($"A flow started by \"{trigger}\" needs a start node (an agent node no required edge leads into), or the event would have no task to start with.") : null;
    }

    private static string? CycleFrom(string node, ILookup<string, string> next, HashSet<string> finished, HashSet<string> path)
    {
        if (finished.Contains(node))
            return null;

        if (!path.Add(node))
            return node;

        foreach (var target in next[node])
        {
            var cycle = CycleFrom(target, next, finished, path);

            if (cycle is not null)
                return cycle;
        }

        path.Remove(node);
        finished.Add(node);

        return null;
    }

    private static string Listed(IReadOnlyList<string> handles) => handles.Count == 0 ? "nothing" : string.Join(", ", handles);
}
