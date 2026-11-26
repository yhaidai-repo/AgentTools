// What a run asks the user's approval for: the worker and what it wants to send it.
export interface WorkerApprovalRequest {
  workerId: string;
  message: string;
}
