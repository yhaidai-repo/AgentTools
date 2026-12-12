namespace PowerLoom.Features.Flows.Models;

// A running execution as the flow ticker reads it: its definition (for its start nodes), when its latest item (a finding aside) last changed, and
// whether an agent's task of it is open with no hold on it (FlowExecutionTasks.WaitsForDispatch).
public sealed record RunningFlowExecution(string Id, string Definition, DateTime? LastItemChange, bool HasTaskWaitingForDispatch);
