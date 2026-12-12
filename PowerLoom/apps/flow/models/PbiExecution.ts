import type { ExecutionBadge } from "./ExecutionBadge";

// An execution that runs for a PBI or for a task of it: a row of the PBI page's Executions panel.
export interface PbiExecution {
  id: string;
  flowName: string;
  badge: ExecutionBadge;
  startedAt: string;
}
