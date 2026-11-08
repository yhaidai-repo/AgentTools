// The narrowing every list shares to show only the work of PowerLoom Flow: a flow, an execution, or any execution at all.
// Filtered in the query on the execution id the flow engine stamps on each task it creates (data.flowExecutionId).
export interface FlowScope {
  /** Only work of this flow's executions. */
  flowId?: string;
  /** Only work of this execution's tasks. */
  executionId?: string;
  /** Only work of tasks that belong to some flow execution: the Flow app's unscoped list. */
  flowRunsOnly?: boolean;
}
