import type { ExecutionEntry } from "./ExecutionEntry";

/** A row of the Executions canvas query: a flow and its executions as Postgres' json_agg returns them (times as JSON strings). */
export interface FlowExecutionRow {
  flowId: string;
  flowName: string;
  executions: ExecutionEntry[];
}
