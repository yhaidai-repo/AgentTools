import type { FlowMarkers } from "@powerloom/core";

/** The refinement run's own task, as its follow-up needs it: `flow` is the task's flow execution and node, null outside a flow. */
export interface RefinementTask {
  id: string;
  pbiId: number;
  data?: unknown;
  flow?: FlowMarkers | null;
}
