namespace PowerLoom.Features.Flows.Models;

// What one edge of an orchestrated flow lets its entry node (the Coordinator) do at run time (FlowGraph.PermissionsFrom): call the worker
// Node it leads to, at most MaxCalls messages in one Coordinator run (the start and follow-ups included), in a live session or through a
// task (Mode, FlowWorkerModes), asking a person first or not (Approval: ask when the flow or the edge asks, auto only when both are). Each
// value is the edge's own setting or its default; EdgeId keeps two edges to the same worker apart, even when their settings are equal.
// packages/core FlowPermission mirrors it.
public sealed record FlowPermission(string EdgeId, FlowNodeInput Node, int MaxCalls, string Mode, string Approval);
