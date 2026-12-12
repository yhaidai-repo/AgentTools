import type { FlowStepStatus } from "@powerloom/core/src/models/FlowExecutionStep";
import type { TaskBucket } from "@powerloom/core/src/models/TaskBucket";
import type { StepRun } from "./StepRun";

// An agent node's row in an execution's block.
export interface AgentBlockStep {
  type: "agent";
  /** The node's id. */
  key: string;
  number: number;
  /** Null while the node has no task yet (pending) or never got one (skipped). */
  taskId: string | null;
  /** The task's title; null without a task. */
  taskTitle: string | null;
  /** The step's task was deleted: its row names it but does not link to it. */
  isTaskDeleted: boolean;
  agentLabel: string;
  /** The agent's canvas colour (its slot in the config's order). */
  color: string;
  status: FlowStepStatus;
  /** What the step's task waits for; null without a task. */
  bucket: TaskBucket | null;
  runs: StepRun[];
  updatedAt: string | null;
  /** Why the dispatcher holds the step's open task, or the agents stopped its blocked one; empty otherwise. */
  heldReasons: string[];
}
