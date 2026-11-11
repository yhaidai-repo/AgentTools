namespace PowerLoom.Features.Flows.Models;

// A flow's canvas (PowerLoom Flow phase 1): the contract of packages/core/src/models/FlowDefinition.ts, validated here
// the same way (FlowDefinitionRules). Every node is an agent with the task kind it
// handles. An edge is "required" (the target waits for the source) or "optional" (the agent may create it).
// `Approval` is the flow's mode, "ask" or "auto" ("ask" when left out); a node may override it with its own. `Loops` holds the
// maximum rounds of each closed circle of calls (FlowLoops): a save fills in the loops it finds and keeps the maximum a caller gave.
public sealed record FlowDefinitionInput(List<FlowNodeInput> Nodes, List<FlowEdgeInput> Edges, string? Approval = null, List<FlowLoopInput>? Loops = null);

public sealed record FlowNodeInput(string Id, string Type, string? Agent, string? Kind, string? Title, int? Runs, FlowPosition Position, string? Approval = null);

public sealed record FlowPosition(double X, double Y);

public sealed record FlowEdgeInput(string Id, string From, string To, string Kind);
