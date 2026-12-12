import type { FlowStepStatus } from "@powerloom/core/src/models/FlowExecutionStep";
import type { TaskBucket } from "@powerloom/core/src/models/TaskBucket";
import type { HumanItemKind } from "./HumanItemKind";

// A person's task, question or finding between agent steps (an approval, a hand-over, a question an agent asked), placed after the step it follows.
export interface HumanBlockStep {
  type: "human";
  kind: HumanItemKind;
  /** The task's id. */
  key: string;
  taskId: string;
  title: string;
  status: FlowStepStatus;
  bucket: TaskBucket;
  updatedAt: string;
  /** An agent task of the execution waits for this item: the row is listed first and says it blocks the flow; left out otherwise. */
  blocking?: boolean;
}
