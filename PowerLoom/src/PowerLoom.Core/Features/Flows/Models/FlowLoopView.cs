namespace PowerLoom.Features.Flows.Models;

// One loop of an execution: the round its tasks have reached (0 before the entry has a task), the maximum and why the loop
// ended; `StopReason` stays null while the loop runs or was stopped by something else (see FlowLoopStops).
public sealed record FlowLoopView(string Entry, List<string> Nodes, string ClosingEdge, int Round, int Max, string? StopReason);
