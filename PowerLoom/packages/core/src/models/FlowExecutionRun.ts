import type { runOutcome } from "@powerloom/db";
import type { FlowRunEstimate } from "./FlowRunEstimate";

// One agent run of a task that belongs to an execution (a node's own task, or one an agent created inside it), with what
// it produced: the result it wrote through write_result, the result items it made, its outputs (the Flow app's execution page).
export interface FlowExecutionRun {
  runId: number;
  /** The run's agent: the agent_run.stage. */
  agent: string;
  taskId: string;
  taskTitle: string;
  /** The node the task carries (`data.flowNodeId`): for a task an agent created, the node of the agent that created it. */
  flowNodeId: string | null;
  /** The run that asked, for a worker's agent session (no task of its own: it is listed under the asker's task); null for a task's run. */
  parentRunId: number | null;
  isLiveSession: boolean;
  outcome: typeof runOutcome.enumValues[number];
  error: string | null;
  startedAt: Date;
  endedAt: Date | null;
  /** run_result.status (complete, partial, blocked); null while the run has no result. */
  resultStatus: string | null;
  resultBody: string | null;
  /** The bodies of the result items (research result, test report) the run listed among its outputs; null when it made none. */
  resultItemsBody: string | null;
  /** What the run listed as made: item ids, note names. */
  outputs: string[];
  /** The run's task's latest estimate; null when neither it nor its PBI has one. */
  estimate: FlowRunEstimate | null;
}
