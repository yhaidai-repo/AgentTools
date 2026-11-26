// What marks a question as the user's approval for the entry of an orchestrated flow to call a worker, under `data.workerApproval`.
// Only the runner's code writes it (no agent tool takes data keys), and only a person answers such a question.
export interface WorkerApprovalMark {
  executionId: string;
  /** The node whose runs ask: the flow's entry. */
  nodeId: string;
  /** The worker agent asked about. */
  workerId: string;
}
