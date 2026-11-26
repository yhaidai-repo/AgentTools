import type { FlowAgentNode } from "./FlowDefinition";
import type { FlowWorkerMode } from "./FlowWorkerMode";

// What one edge of an orchestrated flow lets its entry node (the Coordinator) do at run time (permissionsOf): call the worker node it
// leads to, at most `maxCalls` times (live: messages in one Coordinator run, the start and follow-ups included; task: tasks in one
// flow execution), in a live session or through a task. Each value is the edge's own setting or its default. The backend's FlowPermission mirrors it.
export interface FlowPermission {
  /** The edge's id: two edges to the same worker are two permissions, each with its own limits, even when their settings are equal. */
  edgeId: string;
  node: FlowAgentNode;
  maxCalls: number;
  mode: FlowWorkerMode;
}
