import type { ExecutionEntry } from "./ExecutionEntry";

/** A flow on the Executions canvas: its executions, newest first (never empty). */
export interface FlowExecutionList {
  flowId: string;
  flowName: string;
  executions: ExecutionEntry[];
}
