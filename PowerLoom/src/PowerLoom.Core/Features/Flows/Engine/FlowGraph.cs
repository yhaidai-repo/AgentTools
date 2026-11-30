using PowerLoom.Features.Flows.Models;

namespace PowerLoom.Features.Flows.Engine;

// A snapshot's agent nodes and what feeds each one. A node nothing leads into starts with the execution. An optional edge
// from a node downstream of its target is a back-edge (a hand-back loop): it feeds nothing, so it doesn't count.
// A required edge from an agent node makes the target wait for the source's task, and its agent must hand off to the target
// itself; the engine creates only the nodes that start the execution. A node fed only by optional edges may or may not get
// a task (its upstream agent may create it), so it can't block the execution either.
// That is a fixed flow (FlowKinds). An orchestrated flow starts with its one entry node only: its edges are what that node may call
// (PermissionsFrom), never a requirement, so it has no predecessors, required calls, hand-backs or loops. It may call every node connected
// to it, directly or through worker edges (user decision 2026-11-30), in a live session or through a task, as often as the work needs; a
// worker's own edges are its hand-offs (HandOffsFrom), and an edge's MaxCalls and Mode are not read.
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
    private readonly FlowNodeInput? _entry;
    private readonly List<FlowPermission> _permissions;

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
        Kind = definition.Kind ?? FlowKinds.Fixed;
        _loops = IsFixed ? FlowLoops.Stored(definition) : [];
        _entry = EntryOf();
        _permissions = PermissionsOf(definition);
    }

    /// <summary>The flow's approval mode; null when the definition leaves it out (ask).</summary>
    public string? Approval { get; }

    /// <summary>The flow's kind (FlowKinds): its own, else fixed (a definition saved without one). Any other word stays as it is, so it is
    /// never read as fixed.</summary>
    public string Kind { get; }

    public static FlowGraph Of(FlowDefinitionInput definition) => new(definition);

    /// <summary>The agent nodes in the definition's order.</summary>
    public IReadOnlyList<FlowNodeInput> AgentNodes => _agentNodes;

    /// <summary>The agent nodes that are steps of an execution: every one but the workers (IsWorker).</summary>
    public IEnumerable<FlowNodeInput> StepNodes => _agentNodes.Where(node => !IsWorker(node.Id));

    /// <summary>A node of an orchestrated flow other than its entry: an agent the entry may call, never a step the execution waits for. False in
    /// any other kind, and without exactly one entry. packages/core isWorkerNode mirrors it.</summary>
    public bool IsWorker(string nodeId) => _entry is not null && _entry.Id != nodeId;

    /// <summary>The nodes the engine creates with the execution (the only tasks it creates). Fixed (no kind included): no required predecessor,
    /// and not optional-only. Orchestrated: the one entry node. Any other kind: none.</summary>
    public IReadOnlyList<FlowNodeInput> StartNodes => Kind switch
    {
        FlowKinds.Fixed => _agentNodes.Where(node => !_required[node.Id].Any() && !IsOptionalOnly(node.Id)).ToList(),
        FlowKinds.Orchestrated => EntryNodes(),
        _ => [],
    };

    /// <summary>What the node may call: in an orchestrated flow, one permission per edge on a path from its one entry node, nearest first
    /// (FlowPermission). No other node has any, nor does any node of another kind. packages/core permissionsOf mirrors it.</summary>
    public IReadOnlyList<FlowPermission> PermissionsFrom(string nodeId) => _entry?.Id == nodeId ? _permissions : [];

    /// <summary>What a worker may hand on: the permissions that leave it. None for the entry, for a node no path from the entry reaches, and in
    /// any other kind. packages/core handOffsOf mirrors it.</summary>
    public IReadOnlyList<FlowPermission> HandOffsFrom(string nodeId) => _entry is null || _entry.Id == nodeId ? [] : _permissions.Where(permission => permission.From == nodeId).ToList();

    /// <summary>The loops of the flow (closed circles of calls, FlowLoops), each with its maximum rounds.</summary>
    public IReadOnlyList<FlowLoop> Loops => _loops;

    /// <summary>The loop this node is part of; null for a node outside any loop.</summary>
    public FlowLoop? LoopOf(string nodeId) => _loops.FirstOrDefault(loop => loop.Nodes.Contains(nodeId));

    /// <summary>The round the first task of this node belongs to: 1 for a node in a loop, null otherwise.</summary>
    public int? StartRoundOf(string nodeId) => LoopOf(nodeId) is null ? null : 1;

    public FlowNodeInput? Node(string id) => _nodes.GetValueOrDefault(id);

    /// <summary>The agent nodes a required edge leads from into this node, in edge order; none when the edges are no order (any kind but fixed).</summary>
    public IReadOnlyList<FlowNodeInput> RequiredPredecessors(string nodeId) => IsFixed ? _required[nodeId].Select(id => _nodes[id]).ToList() : [];

    /// <summary>The agent nodes an optional edge leads from into this node; none when the edges are no order (any kind but fixed).</summary>
    public IReadOnlyList<FlowNodeInput> OptionalPredecessors(string nodeId) => IsFixed ? _optional[nodeId].Select(id => _nodes[id]).ToList() : [];

    /// <summary>The task kinds of the agent nodes an optional edge leads to from this node: what its agent may create (a call). Any kind but
    /// fixed: the kinds of an orchestrated entry's workers, each once; any other node may create none.</summary>
    public IReadOnlyList<string> OptionalKinds(string nodeId) => IsFixed ? _optionalOut[nodeId].Select(id => _nodes[id].Kind!).Distinct(StringComparer.Ordinal).ToList() : WorkerKinds(nodeId);

    /// <summary>The task kinds of the agent nodes a required edge leads to from this node: what its agent must hand off to; none when the
    /// edges are no order (any kind but fixed).</summary>
    public IReadOnlyList<string> RequiredKinds(string nodeId) => IsFixed ? _requiredOut[nodeId].Select(id => _nodes[id].Kind!).Distinct(StringComparer.Ordinal).ToList() : [];

    /// <summary>Fed by agent nodes through optional edges only (back-edges from downstream nodes don't count): the engine never creates its task.</summary>
    public bool IsOptionalOnly(string nodeId) => !_required[nodeId].Any() && _forwardOptional[nodeId].Any();

    private bool IsFixed => Kind == FlowKinds.Fixed;

    private List<FlowNodeInput> EntryNodes()
    {
        return _entry is null ? [] : [_entry];
    }

    // A save refuses an orchestrated flow without exactly one entry (FlowDefinitionRules); should a snapshot hold none or several, no
    // other node starts or calls in the entry's place.
    private FlowNodeInput? EntryOf()
    {
        if (Kind != FlowKinds.Orchestrated)
        {
            return null;
        }

        var entries = _agentNodes.Where(node => node.Entry == true).ToList();

        return entries.Count == 1 ? entries[0] : null;
    }

    // The edges on a path from the entry, nearest first: the entry's own, then those of the nodes they lead to, and so on. An edge back into the
    // entry is refused by a save; should a snapshot hold one, the entry still can't call itself.
    private List<FlowPermission> PermissionsOf(FlowDefinitionInput definition)
    {
        if (_entry is null)
        {
            return [];
        }

        var reached = new HashSet<string> { _entry.Id };
        var pending = new Queue<string>([_entry.Id]);
        var permissions = new List<FlowPermission>();

        while (pending.Count > 0)
        {
            var leaving = EdgesLeaving(definition, pending.Dequeue());

            permissions.AddRange(leaving.Select(PermissionOf));
            leaving.Select(edge => edge.To).Distinct().Where(id => reached.Add(id)).ToList().ForEach(pending.Enqueue);
        }

        return permissions;
    }

    private List<FlowEdgeInput> EdgesLeaving(FlowDefinitionInput definition, string nodeId)
    {
        return definition.Edges.Where(edge => edge.From == nodeId && edge.To != _entry!.Id && edge.To != nodeId && _nodes.ContainsKey(edge.To)).ToList();
    }

    private FlowPermission PermissionOf(FlowEdgeInput edge)
    {
        return new FlowPermission(edge.Id, edge.From, _nodes[edge.To]);
    }

    // What a node of an orchestrated flow may create: the kinds of its permissions (the entry) or of its hand-offs (a worker).
    private List<string> WorkerKinds(string nodeId)
    {
        return PermissionsFrom(nodeId).Concat(HandOffsFrom(nodeId)).Select(permission => permission.Node.Kind!).Distinct(StringComparer.Ordinal).ToList();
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
