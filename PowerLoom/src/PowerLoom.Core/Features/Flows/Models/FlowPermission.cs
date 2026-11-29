namespace PowerLoom.Features.Flows.Models;

// What one edge of an orchestrated flow lets its entry node (the Coordinator) do at run time (FlowGraph.PermissionsFrom): call the worker
// Node it leads to, in a live session or through a task, as often as the work needs. EdgeId keeps two edges to the same worker apart.
// packages/core FlowPermission mirrors it.
public sealed record FlowPermission(string EdgeId, FlowNodeInput Node);
