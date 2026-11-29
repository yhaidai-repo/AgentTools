import type { FlowAgentNode } from "./FlowDefinition";

// What one edge of an orchestrated flow lets its entry node (the Coordinator) do at run time (permissionsOf): call the worker node it
// leads to, in a live session or through a task, as often as the work needs. The backend's FlowPermission mirrors it.
export interface FlowPermission {
  /** The edge's id: two edges to the same worker are two permissions. */
  edgeId: string;
  node: FlowAgentNode;
}
