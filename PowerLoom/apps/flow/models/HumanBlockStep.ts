import type { FlowStepStatus } from "@powerloom/core/src/models/FlowExecutionStep";
import type { TaskBucket } from "@powerloom/core/src/models/TaskBucket";

// A person's task between agent steps (an approval or a hand-over), placed after the step it follows.
export interface HumanBlockStep {
  type: "human";
  /** The task's id. */
  key: string;
  taskId: string;
  title: string;
  status: FlowStepStatus;
  bucket: TaskBucket;
  updatedAt: string;
}
