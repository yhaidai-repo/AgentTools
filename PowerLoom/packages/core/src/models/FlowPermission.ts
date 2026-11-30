import type { FlowAgentNode } from "./FlowDefinition";

// What one edge of an orchestrated flow lets its entry node (the Coordinator) do at run time (permissionsOf): call the node the edge
// leads to, in a live session or through a task, as often as the work needs. The edge may leave a worker the entry reaches (user decision
// 2026-11-30): it is then that worker's hand-off (handOffsOf). The backend's FlowPermission mirrors it.
export interface FlowPermission {
  /** The edge's id: two edges to the same worker are two permissions. */
  edgeId: string;
  /** The node the edge leaves: the entry, or a worker the entry reaches. */
  from: string;
  node: FlowAgentNode;
}
