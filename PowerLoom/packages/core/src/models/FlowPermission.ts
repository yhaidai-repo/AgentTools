import type { ApprovalMode } from "./ApprovalMode";
import type { FlowAgentNode } from "./FlowDefinition";
import type { FlowWorkerMode } from "./FlowWorkerMode";

// What one edge of an orchestrated flow lets its entry node (the Coordinator) do at run time (permissionsOf): call the worker node it
// leads to, at most `maxCalls` messages in one Coordinator run (the start and follow-ups included), in a live session or through a
// task, asking a person first or not. Each value is the edge's own setting or its default. The backend's FlowPermission mirrors it.
export interface FlowPermission {
  /** The edge's id: two edges to the same worker are two permissions, each with its own limits, even when their settings are equal. */
  edgeId: string;
  node: FlowAgentNode;
  maxCalls: number;
  mode: FlowWorkerMode;
  /** Ask when the flow or the edge asks; auto only when both are auto (an edge without its own takes the flow's). */
  approval: ApprovalMode;
}
