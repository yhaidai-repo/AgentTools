// A flow worker's task as the task that called it reads it once it has waited: how it stands and its latest run's result.
export interface WorkerResult {
  taskId: string;
  agent: string;
  taskStatus: string;
  /** What the task was closed with (a cancel's reason). */
  resolution: string | null;
  /** Null, as its status and body are, when no run of the task recorded a result. */
  runId: number | null;
  resultStatus: string | null;
  body: string | null;
}
