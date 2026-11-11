namespace PowerLoom.Features.Flows.Models;

// A loop the graph found: `Nodes` run from `Entry` round the circle, `ClosingEdge` is the optional call from `Decider` (the last
// node) back into the entry, and `Max` the passes through the loop a run may make in total (max 3: the loop runs at most 3 times, 2 hand-backs).
public sealed record FlowLoop(List<string> Nodes, string Entry, string ClosingEdge, string Decider, int Max);
