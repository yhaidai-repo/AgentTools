// What a refinement run handed on: the user's questions and tasks, the agent tasks it created on the PBI (research), and
// whether it queued planning. `taskId`: the run's own refinement task, still open while the run commits.
import type { FlowMarkers, RunModel } from "@powerloom/core";

export interface RefinementFollowUp {
  pbiId: number;
  runId: number;
  taskId: string | null;
  userItemIds: string[];
  agentItemIds: string[];
  planningQueued: boolean;
  /** The run's own task's chosen model: the follow-up takes it (an open follow-up it joins keeps its own). */
  runModel?: RunModel | null;
  /** The run's own task's flow execution and node: the follow-up carries the node's work on inside that execution. */
  flow?: FlowMarkers | null;
}
