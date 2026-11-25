using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows.Models;

namespace PowerLoom.Features.Flows.Engine;

// A snapshot's agent nodes and what feeds each one. A node nothing leads into starts with the execution. An optional edge
// from a node downstream of its target is a back-edge (a hand-back loop): it feeds nothing, so it doesn't count.
// A required edge from an agent node makes the target wait for the source's task, and its agent must hand off to the target
// itself; the engine creates only the nodes that start the execution. A node fed only by optional edges may or may not get
// a task (its upstream agent may create it), so it can't block the execution either.
// That is a fixed flow (FlowKinds). An orchestrated flow starts with its one entry node only: its edges are what that node may call
// (PermissionsFrom), never an order, so it has no predecessors, required calls, hand-backs or loops. An edge's limits left out are
// 5 messages per Coordinator run, the start and follow-ups included (Q-9000016-002), a live session (Q-9000016-003) and the flow's
// approval, ask on either the flow or the edge winning (Q-9000016-004).
public sealed class FlowGraph
{
    private const int DefaultEdgeCalls = 5;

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

    /// <summary>The nodes the engine creates with the execution (the only tasks it creates). Fixed (no kind included): no required predecessor,
    /// and not optional-only. Orchestrated: the one entry node. Any other kind: none.</summary>
    public IReadOnlyList<FlowNodeInput> StartNodes => Kind switch
    {
        FlowKinds.Fixed => _agentNodes.Where(node => !_required[node.Id].Any() && !IsOptionalOnly(node.Id)).ToList(),
        FlowKinds.Orchestrated => EntryNodes(),
        _ => [],
    };

    /// <summary>What the node may call: in an orchestrated flow, one permission per edge out of its one entry node, in edge order, each with
    /// the edge's limits or their defaults (FlowPermission). No other node has any, nor does any node of another kind. packages/core
    /// permissionsOf mirrors it.</summary>
    public IReadOnlyList<FlowPermission> PermissionsFrom(string nodeId) => _entry?.Id == nodeId ? _permissions : [];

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
    /// fixed: the kinds of an orchestrated entry's task-mode workers, each once; any other node may create none.</summary>
    public IReadOnlyList<string> OptionalKinds(string nodeId) => IsFixed ? _optionalOut[nodeId].Select(id => _nodes[id].Kind!).Distinct(StringComparer.Ordinal).ToList() : TaskKinds(nodeId);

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

    // An edge back into the entry is refused by a save; should a snapshot hold one, the entry still can't call itself.
    private List<FlowPermission> PermissionsOf(FlowDefinitionInput definition)
    {
        if (_entry is null)
        {
            return [];
        }

        return definition.Edges.Where(edge => edge.From == _entry.Id && edge.To != _entry.Id && _nodes.ContainsKey(edge.To)).Select(PermissionOf).ToList();
    }

    private FlowPermission PermissionOf(FlowEdgeInput edge)
    {
        return new FlowPermission(edge.Id, _nodes[edge.To], edge.MaxCalls ?? DefaultEdgeCalls, edge.Mode ?? FlowWorkerModes.Live, EffectiveApprovalOf(edge));
    }

    // Auto only when both the flow and the edge are auto: a flow without an approval asks, and an edge without one takes the flow's. A node's
    // own approval (kept only for flows saved with it) plays no part, so it can't turn an ask into an auto.
    private string EffectiveApprovalOf(FlowEdgeInput edge)
    {
        var flowApproval = Approval ?? RunConfigs.Ask;
        var edgeApproval = edge.Approval ?? flowApproval;

        return flowApproval == RunConfigs.Auto && edgeApproval == RunConfigs.Auto ? RunConfigs.Auto : RunConfigs.Ask;
    }

    // A worker the entry calls in a live session gets no task from it, so only the task-mode permissions are kinds it may create.
    private List<string> TaskKinds(string nodeId)
    {
        return PermissionsFrom(nodeId).Where(permission => permission.Mode == FlowWorkerModes.Task).Select(permission => permission.Node.Kind!).Distinct(StringComparer.Ordinal).ToList();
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
