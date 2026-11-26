namespace PowerLoom.Features.Flows.Models;

// What one edge of an orchestrated flow lets its entry node (the Coordinator) do at run time (FlowGraph.PermissionsFrom): call the worker
// Node it leads to, at most MaxCalls times (live: messages in one Coordinator run; task: tasks in one execution), in a live session or through a
// task (Mode, FlowWorkerModes). Each value is the edge's own setting or its default; EdgeId keeps two edges to the same worker apart,
// even when their settings are equal. packages/core FlowPermission mirrors it.
public sealed record FlowPermission(string EdgeId, FlowNodeInput Node, int MaxCalls, string Mode);
