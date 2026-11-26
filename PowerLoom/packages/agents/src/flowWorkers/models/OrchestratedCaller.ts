import type { FlowDefinition, FlowMarkers } from "@powerloom/core";

// A task of an orchestrated flow execution: its node, and the execution's definition; null when that can't be read, so the flow's
// limits are unknown.
export interface OrchestratedCaller {
  taskId: string;
  markers: FlowMarkers;
  /** The task's node key (`data.key`): set on a node's own task only. */
  key: string | null;
  definition: FlowDefinition | null;
}
