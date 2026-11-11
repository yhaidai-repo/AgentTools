using PowerLoom.Contracts;
using PowerLoom.Features.Flows.Models;

namespace PowerLoom.Features.Flows.Engine;

// The loops of a definition (PowerLoom Flow, loops): a closed circle of calls between agent nodes. Each one is found from the edges
// alone, so a stored definition can never disagree with its own edges; the only thing a caller sets is the maximum rounds
// (`Loops[].Max`, found by the closing edge's id, 3 when left out). A definition holds the loops its `Loops` name (a save writes
// them all): one saved before loops has none, so an execution running at deploy keeps working as it did.
// packages/core flowLoops.ts mirrors it.
//   - The circle is entered at one node, the entry: the node the execution starts at or the one a call from outside leads into.
//   - The call from the circle's last node (the decider) back into the entry is the closing edge and must be optional: that
//     agent decides whether to go another round, and in the last round it may only hand on or stop.
//   - Every other call out of a loop node to a node outside it (a hand-on) must be optional too.
//   - Overlapping or nested cycles are refused (v1): every node of a loop has exactly one call in and one out inside it.
//   - A cycle of required edges only is refused earlier (FlowDefinitionRules.RequiredCycleProblem).
public static class FlowLoops
{
    public const int DefaultMax = 3;
    public const int MostRounds = 20;

    /// <summary>The loops of a definition, or the first rule they break (what a save checks).</summary>
    public static Outcome<List<FlowLoop>> Of(FlowDefinitionInput definition)
    {
        var edges = ForwardEdges(definition);
        var loops = new List<FlowLoop>();

        foreach (var circle in CyclicGroups(definition, edges))
        {
            var found = LoopOf(definition, circle, edges);

            if (!found.Ok)
            {
                return Outcome<List<FlowLoop>>.Failure(found.Problem);
            }

            loops.Add(found.Value);
        }

        var leaving = ExitProblem(loops, edges);

        return leaving is null ? Outcome<List<FlowLoop>>.Success(loops) : Outcome<List<FlowLoop>>.Failure(leaving);
    }

    /// <summary>Every loop the edges form that can be built; one a rule refuses is left out.</summary>
    public static List<FlowLoop> Detected(FlowDefinitionInput definition)
    {
        var edges = ForwardEdges(definition);

        return CyclicGroups(definition, edges).Select(circle => LoopOf(definition, circle, edges)).Where(found => found.Ok).Select(found => found.Value!).ToList();
    }

    /// <summary>The loops the definition holds: the detected ones its `Loops` name by their closing edge (none for a flow saved before loops).</summary>
    public static List<FlowLoop> Stored(FlowDefinitionInput definition)
    {
        var named = (definition.Loops ?? []).Select(loop => loop.ClosingEdge).ToHashSet();

        return Detected(definition).Where(loop => named.Contains(loop.ClosingEdge)).ToList();
    }

    /// <summary>The definition with the loops it has written into it, each keeping the maximum the caller gave (what a save stores).</summary>
    public static FlowDefinitionInput Resolved(FlowDefinitionInput definition)
    {
        var stored = Detected(definition).Select(loop => new FlowLoopInput(loop.ClosingEdge, loop.Max, loop.Nodes, loop.Entry)).ToList();

        return definition with { Loops = stored.Count == 0 ? null : stored };
    }

    private static List<FlowEdgeInput> ForwardEdges(FlowDefinitionInput definition)
    {
        var ids = definition.Nodes.Select(node => node.Id).ToHashSet();

        return definition.Edges.Where(edge => ids.Contains(edge.From) && ids.Contains(edge.To) && edge.From != edge.To).ToList();
    }

    private static Outcome<FlowLoop> LoopOf(FlowDefinitionInput definition, List<string> circle, List<FlowEdgeInput> edges)
    {
        var inside = edges.Where(edge => circle.Contains(edge.From) && circle.Contains(edge.To)).ToList();

        if (!IsSingleCircle(circle, inside))
        {
            return Refused($"Nodes {Quoted(circle)} form cycles that overlap or nest; a loop must be one circle of calls that shares no node with another.");
        }

        var entries = circle.Where(node => IsEntry(node, circle, edges, inside)).ToList();

        return entries.Count == 1 ? ClosedLoopOf(definition, entries[0], inside) : Refused(EntryProblem(circle, entries));
    }

    private static string EntryProblem(List<string> circle, List<string> entries)
    {
        var ways = entries.Count == 0 ? "no way in" : $"more than one way in ({Quoted(entries)})";

        return $"The loop through {Quoted(circle)} has {ways}; make its first call required so it is entered at one node.";
    }

    // The loop from its entry: the call back into the entry closes it (optional), and the maximum rounds comes from the definition's `Loops`.
    private static Outcome<FlowLoop> ClosedLoopOf(FlowDefinitionInput definition, string entry, List<FlowEdgeInput> inside)
    {
        var ordered = Ordered(entry, inside);
        var closing = inside.Single(edge => edge.To == entry);

        if (closing.Kind != FlowEdgeKinds.Optional)
        {
            return Refused($"Edge \"{closing.Id}\": the call from \"{closing.From}\" back to \"{closing.To}\" closes a loop, so it must be optional (the agent of \"{closing.From}\" decides whether to go another round).");
        }

        var max = definition.Loops?.FirstOrDefault(loop => loop.ClosingEdge == closing.Id)?.Max ?? DefaultMax;

        if (max is < 1 or > MostRounds)
        {
            return Refused($"The loop through {Quoted(ordered)}: the maximum rounds (passes through the loop in total) is a whole number from 1 to {MostRounds} (got {max}).");
        }

        return Outcome<FlowLoop>.Success(new FlowLoop(ordered, entry, closing.Id, closing.From, max));
    }

    // A required call from a loop's node to a node outside it would make the agent leave the loop in every round.
    private static Problem? ExitProblem(List<FlowLoop> loops, List<FlowEdgeInput> edges)
    {
        var edge = edges.FirstOrDefault(candidate => candidate.Kind == FlowEdgeKinds.Required && loops.Any(loop => loop.Nodes.Contains(candidate.From) && !loop.Nodes.Contains(candidate.To)));

        return edge is null ? null : Problem.Invalid($"Edge \"{edge.Id}\": the call from \"{edge.From}\" to \"{edge.To}\" leaves a loop, so it must be optional (the agent decides when to leave).");
    }

    // Every node has one call in and one out inside the group, so the group is one circle and the order is unambiguous.
    private static bool IsSingleCircle(List<string> circle, List<FlowEdgeInput> inside)
    {
        return inside.Count == circle.Count && circle.All(node => inside.Count(edge => edge.From == node) == 1 && inside.Count(edge => edge.To == node) == 1);
    }

    // The node the execution enters the circle at: a call from outside leads into it, or nothing but the circle's optional call
    // does (so it is a start node: FlowGraph.StartNodes).
    private static bool IsEntry(string node, List<string> circle, List<FlowEdgeInput> edges, List<FlowEdgeInput> inside)
    {
        var fromOutside = edges.Any(edge => edge.To == node && !circle.Contains(edge.From));

        return fromOutside || inside.Single(edge => edge.To == node).Kind == FlowEdgeKinds.Optional;
    }

    private static List<string> Ordered(string entry, List<FlowEdgeInput> inside)
    {
        var ordered = new List<string> { entry };

        for (var next = inside.Single(edge => edge.From == entry).To; next != entry; next = inside.Single(edge => edge.From == next).To)
        {
            ordered.Add(next);
        }

        return ordered;
    }

    // The groups of two or more nodes that can reach each other, in the definition's node order.
    private static List<List<string>> CyclicGroups(FlowDefinitionInput definition, List<FlowEdgeInput> edges)
    {
        var order = definition.Nodes.Select(node => node.Id).ToList();
        var groups = StronglyConnectedGroups.Of(order, edges.ToLookup(edge => edge.From, edge => edge.To));

        return groups.Where(group => group.Count > 1).Select(group => order.Where(group.Contains).ToList()).OrderBy(group => order.IndexOf(group[0])).ToList();
    }

    private static string Quoted(IEnumerable<string> nodes) => string.Join(", ", nodes.Select(node => $"\"{node}\""));

    private static Outcome<FlowLoop> Refused(string message) => Outcome<FlowLoop>.Failure(Problem.Invalid(message));
}
