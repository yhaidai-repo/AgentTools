// A question of an execution that still waits for the user's approval to call a worker.
export interface OpenWorkerApproval {
  questionId: string;
  /** The worker agent asked about. */
  workerId: string;
}
