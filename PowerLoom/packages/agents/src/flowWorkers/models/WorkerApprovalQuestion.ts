import type { WorkerApprovalMark } from "@powerloom/core";

// What the user's approval question is written from.
export interface WorkerApprovalQuestion {
  taskId: string;
  askerLabel: string;
  workerLabel: string;
  message: string;
  mark: WorkerApprovalMark;
}
