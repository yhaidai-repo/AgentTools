namespace PowerLoom.Features.Flows.Models;

// What one edge of an orchestrated flow lets its entry node (the Coordinator) do at run time (FlowGraph.PermissionsFrom): call the Node the
// edge leads to, in a live session or through a task, as often as the work needs. The edge leaves the entry or a worker the entry reaches
// (From; user decision 2026-11-30), in which case it is that worker's hand-off (FlowGraph.HandOffsFrom). EdgeId keeps two edges to the same
// worker apart. packages/core FlowPermission mirrors it.
public sealed record FlowPermission(string EdgeId, string From, FlowNodeInput Node);
