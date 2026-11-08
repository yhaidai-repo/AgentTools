// The Runs page filters, read from the URL. agent: "" = every agent; outcome: "" = every outcome.
export interface RunListFilter {
  agent: string;
  range: string;
  outcome: string;
  /** Only runs of this flow's executions (their tasks carry data.flowExecutionId). */
  flowId?: string;
  /** Only runs of this execution's tasks. */
  executionId?: string;
  /** Only runs of tasks that belong to some flow execution: the Flow app's unscoped list. */
  flowRunsOnly?: boolean;
}
