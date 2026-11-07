using PowerLoom.Features.Flows.Models;

namespace PowerLoom.Features.Flows.Engine;

// A snapshot's agent nodes and what feeds each one. A node fed by the trigger, or by nothing, starts with the execution.
// A required edge from an agent node makes the target wait for the source's task; a node fed only by optional edges is
// never created by the engine (its upstream agent may create the task itself: today's canAssign), so it can't block the
// execution either.
public sealed class FlowGraph
{
    private readonly List<FlowNodeInput> _agentNodes;
    private readonly Dictionary<string, FlowNodeInput> _nodes;
    private readonly ILookup<string, string> _required;
    private readonly ILookup<string, string> _optional;
    private readonly ILookup<string, string> _optionalOut;
    private readonly HashSet<string> _requiredOut;
    private readonly HashSet<string> _fromTrigger;

    private FlowGraph(FlowDefinitionInput definition)
    {
        _agentNodes = definition.Nodes.Where(node => node.Type == FlowNodeTypes.Agent).ToList();
        _nodes = _agentNodes.ToDictionary(node => node.Id);
        _required = definition.Edges.Where(edge => edge.Kind == FlowEdgeKinds.Required && _nodes.ContainsKey(edge.From) && _nodes.ContainsKey(edge.To)).ToLookup(edge => edge.To, edge => edge.From);
        _optional = definition.Edges.Where(edge => edge.Kind == FlowEdgeKinds.Optional && _nodes.ContainsKey(edge.From) && _nodes.ContainsKey(edge.To)).ToLookup(edge => edge.To, edge => edge.From);
        _optionalOut = definition.Edges.Where(edge => edge.Kind == FlowEdgeKinds.Optional && _nodes.ContainsKey(edge.From) && _nodes.ContainsKey(edge.To)).ToLookup(edge => edge.From, edge => edge.To);
        _requiredOut = definition.Edges.Where(edge => edge.Kind == FlowEdgeKinds.Required && _nodes.ContainsKey(edge.From) && _nodes.ContainsKey(edge.To)).Select(edge => edge.From).ToHashSet();
        Approval = definition.Approval;
        _fromTrigger = definition.Edges.Where(edge => edge.From == FlowNodeTypes.TriggerId).Select(edge => edge.To).ToHashSet();
    }

    /// <summary>The flow's approval mode; null when the definition leaves it out (ask).</summary>
    public string? Approval { get; }

    public static FlowGraph Of(FlowDefinitionInput definition) => new(definition);

    /// <summary>The agent nodes in the definition's order.</summary>
    public IReadOnlyList<FlowNodeInput> AgentNodes => _agentNodes;

    /// <summary>The nodes the engine creates with the execution: no required predecessor, and not optional-only.</summary>
    public IReadOnlyList<FlowNodeInput> StartNodes => _agentNodes.Where(node => !_required[node.Id].Any() && !IsOptionalOnly(node.Id)).ToList();

    public FlowNodeInput? Node(string id) => _nodes.GetValueOrDefault(id);

    /// <summary>The agent nodes a required edge leads from into this node, in edge order.</summary>
    public IReadOnlyList<FlowNodeInput> RequiredPredecessors(string nodeId) => _required[nodeId].Select(id => _nodes[id]).ToList();

    /// <summary>The agent nodes an optional edge leads from into this node.</summary>
    public IReadOnlyList<FlowNodeInput> OptionalPredecessors(string nodeId) => _optional[nodeId].Select(id => _nodes[id]).ToList();

    /// <summary>The task kinds of the agent nodes an optional edge leads to from this node: what its agent may create.</summary>
    public IReadOnlyList<string> OptionalKinds(string nodeId) => _optionalOut[nodeId].Select(id => _nodes[id].Kind!).Distinct(StringComparer.Ordinal).ToList();

    /// <summary>A required edge leads out of this node: the engine creates what follows it.</summary>
    public bool HasRequiredSuccessor(string nodeId) => _requiredOut.Contains(nodeId);

    /// <summary>Fed by agent nodes through optional edges only, and not by the trigger: the engine never creates its task.</summary>
    public bool IsOptionalOnly(string nodeId) => !_fromTrigger.Contains(nodeId) && !_required[nodeId].Any() && _optional[nodeId].Any();
}
