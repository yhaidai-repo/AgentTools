import type { FlowExecutionStatus } from "@powerloom/db";

// An execution that runs for a PBI or for a task of it: a row of the PBI page's Executions panel.
export interface PbiExecution {
  id: string;
  flowName: string;
  status: FlowExecutionStatus;
  startedAt: string;
}
