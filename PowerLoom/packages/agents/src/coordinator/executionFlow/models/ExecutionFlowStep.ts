/** How far one node's task has got, as the Coordinator reads it: the step's state in the words of the prompt, its latest run and that run's cost, and the last result in one line. */
export interface ExecutionFlowStep {
  /** done, running, blocked, waiting, cancelled or not started. */
  state: string;
  taskId: string | null;
  runId: number | null;
  costUsd: number | null;
  /** The first line of the latest result the node's task wrote; null while it has none. */
  result: string | null;
}
