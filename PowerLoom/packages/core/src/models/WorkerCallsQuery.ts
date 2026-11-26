// Which stored tasks count as calls of one worker node by one task of a flow execution.
export interface WorkerCallsQuery {
  executionId: string;
  /** The task whose runs called the worker. */
  callerTaskId: string;
  nodeId: string;
  /** The current run's commit chain, whose own tasks are not counted. */
  commitRootRunId: number;
}
