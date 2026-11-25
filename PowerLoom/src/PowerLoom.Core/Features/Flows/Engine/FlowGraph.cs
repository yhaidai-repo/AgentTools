using PowerLoom.Features.Flows.Models;

namespace PowerLoom.Features.Flows.Engine;

// A snapshot's agent nodes and what feeds each one. A node nothing leads into starts with the execution. An optional edge
// from a node downstream of its target is a back-edge (a hand-back loop): it feeds nothing, so it doesn't count.
// A required edge from an agent node makes the target wait for the source's task, and its agent must hand off to the target
// itself; the engine creates only the nodes that start the execution. A node fed only by optional edges may or may not get
// a task (its upstream agent may create it), so it can't block the execution either.
// That is a fixed flow (FlowKinds). An orchestrated flow starts with its one entry node only: its edges are what that node may call.
public sealed class FlowGraph
{
    private readonly List<FlowNodeInput> _agentNodes;
    private readonly Dictionary<string, FlowNodeInput> _nodes;
    private readonly ILookup<string, string> _required;
    private readonly ILookup<string, string> _optional;
    private readonly ILookup<string, string> _optionalOut;
    private readonly ILookup<string, string> _requiredOut;
    private readonly ILookup<string, string> _forwardOptional;
    private readonly List<FlowLoop> _loops;
    private readonly string? _kind;

    private FlowGraph(FlowDefinitionInput definition)
    {
        _agentNodes = definition.Nodes.Where(node => node.Type == FlowNodeTypes.Agent).ToList();
        _nodes = _agentNodes.ToDictionary(node => node.Id);
        _required = definition.Edges.Where(edge => edge.Kind == FlowEdgeKinds.Required && _nodes.ContainsKey(edge.From) && _nodes.ContainsKey(edge.To)).ToLookup(edge => edge.To, edge => edge.From);
        _optional = definition.Edges.Where(edge => edge.Kind == FlowEdgeKinds.Optional && _nodes.ContainsKey(edge.From) && _nodes.ContainsKey(edge.To)).ToLookup(edge => edge.To, edge => edge.From);
        _optionalOut = definition.Edges.Where(edge => edge.Kind == FlowEdgeKinds.Optional && _nodes.ContainsKey(edge.From) && _nodes.ContainsKey(edge.To)).ToLookup(edge => edge.From, edge => edge.To);
        _requiredOut = definition.Edges.Where(edge => edge.Kind == FlowEdgeKinds.Required && _nodes.ContainsKey(edge.From) && _nodes.ContainsKey(edge.To)).ToLookup(edge => edge.From, edge => edge.To);
        Approval = definition.Approval;
        _forwardOptional = ForwardOptionalEdges(definition);
        _loops = FlowLoops.Stored(definition);
        _kind = definition.Kind;
    }

    /// <summary>The flow's approval mode; null when the definition leaves it out (ask).</summary>
    public string? Approval { get; }

    public static FlowGraph Of(FlowDefinitionInput definition) => new(definition);

    /// <summary>The agent nodes in the definition's order.</summary>
    public IReadOnlyList<FlowNodeInput> AgentNodes => _agentNodes;

    /// <summary>The nodes the engine creates with the execution (the only tasks it creates). Fixed (no kind included): no required predecessor,
    /// and not optional-only. Orchestrated: the one entry node. Any other kind: none.</summary>
    public IReadOnlyList<FlowNodeInput> StartNodes => _kind switch
    {
        null or FlowKinds.Fixed => _agentNodes.Where(node => !_required[node.Id].Any() && !IsOptionalOnly(node.Id)).ToList(),
        FlowKinds.Orchestrated => EntryNodes(),
        _ => [],
    };

    public string Kind => FlowKinds.Fixed;

    public IReadOnlyList<FlowPermission> PermissionsFrom(string nodeId) => [];

    /// <summary>The loops of the flow (closed circles of calls, FlowLoops), each with its maximum rounds.</summary>
    public IReadOnlyList<FlowLoop> Loops => _loops;

    /// <summary>The loop this node is part of; null for a node outside any loop.</summary>
    public FlowLoop? LoopOf(string nodeId) => _loops.FirstOrDefault(loop => loop.Nodes.Contains(nodeId));

    /// <summary>The round the first task of this node belongs to: 1 for a node in a loop, null otherwise.</summary>
    public int? StartRoundOf(string nodeId) => LoopOf(nodeId) is null ? null : 1;

    public FlowNodeInput? Node(string id) => _nodes.GetValueOrDefault(id);

    /// <summary>The agent nodes a required edge leads from into this node, in edge order.</summary>
    public IReadOnlyList<FlowNodeInput> RequiredPredecessors(string nodeId) => _required[nodeId].Select(id => _nodes[id]).ToList();

    /// <summary>The agent nodes an optional edge leads from into this node.</summary>
    public IReadOnlyList<FlowNodeInput> OptionalPredecessors(string nodeId) => _optional[nodeId].Select(id => _nodes[id]).ToList();

    /// <summary>The task kinds of the agent nodes an optional edge leads to from this node: what its agent may create (a call).</summary>
    public IReadOnlyList<string> OptionalKinds(string nodeId) => _optionalOut[nodeId].Select(id => _nodes[id].Kind!).Distinct(StringComparer.Ordinal).ToList();

    /// <summary>The task kinds of the agent nodes a required edge leads to from this node: what its agent must hand off to.</summary>
    public IReadOnlyList<string> RequiredKinds(string nodeId) => _requiredOut[nodeId].Select(id => _nodes[id].Kind!).Distinct(StringComparer.Ordinal).ToList();

    /// <summary>Fed by agent nodes through optional edges only (back-edges from downstream nodes don't count): the engine never creates its task.</summary>
    public bool IsOptionalOnly(string nodeId) => !_required[nodeId].Any() && _forwardOptional[nodeId].Any();

    // A save refuses an orchestrated flow without exactly one entry (FlowDefinitionRules); should a snapshot hold none or several, no
    // other node starts in the entry's place.
    private List<FlowNodeInput> EntryNodes()
    {
        var entries = _agentNodes.Where(node => node.Entry == true).ToList();

        return entries.Count == 1 ? entries : [];
    }

    // The optional edges whose source is not reachable from the target through any edge: the ones that really feed it.
    private ILookup<string, string> ForwardOptionalEdges(FlowDefinitionInput definition)
    {
        var next = definition.Edges.Where(edge => _nodes.ContainsKey(edge.From) && _nodes.ContainsKey(edge.To)).ToLookup(edge => edge.From, edge => edge.To);
        var downstream = _agentNodes.ToDictionary(node => node.Id, node => DownstreamOf(node.Id, next));

        return definition.Edges
            .Where(edge => edge.Kind == FlowEdgeKinds.Optional && _nodes.ContainsKey(edge.From) && _nodes.ContainsKey(edge.To) && !downstream[edge.To].Contains(edge.From))
            .ToLookup(edge => edge.To, edge => edge.From);
    }

    private static HashSet<string> DownstreamOf(string nodeId, ILookup<string, string> next)
    {
        var reached = new HashSet<string>();
        var pending = new Stack<string>(next[nodeId]);

        while (pending.Count > 0)
        {
            var current = pending.Pop();

            if (reached.Add(current))
                next[current].ToList().ForEach(pending.Push);
        }

        return reached;
    }
}
