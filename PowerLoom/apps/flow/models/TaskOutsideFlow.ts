import type { TaskBucket } from "@powerloom/core/src/models/TaskBucket";

// A row of the "Not in a flow" block: a task that is neither a step of an execution nor the target of one.
export interface TaskOutsideFlow {
  id: string;
  kind: string;
  title: string;
  status: string;
  /** What the task waits for (the status pills read it). */
  bucket: TaskBucket;
  updatedAt: string;
}
