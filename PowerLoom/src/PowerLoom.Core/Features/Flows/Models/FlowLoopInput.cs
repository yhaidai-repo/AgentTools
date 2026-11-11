namespace PowerLoom.Features.Flows.Models;

// A loop as a definition holds it (PowerLoom Flow, loops): the calls of a flow that form a closed circle, found when the flow is
// saved (FlowLoops). `ClosingEdge` names the call back into the entry and is all a caller needs to give; `Max` is the maximum
// rounds, counted as passes in total (3 when left out: the loop runs at most 3 times); `Nodes` (from the entry round the circle) and `Entry` are filled in on save.
public sealed record FlowLoopInput(string ClosingEdge, int? Max = null, List<string>? Nodes = null, string? Entry = null);
