import type { FlowExecutionStatus } from "@powerloom/db";
import type { ExecutionBadge } from "./ExecutionBadge";
import type { TargetView } from "@/lib/views";

// One line of the Executions page: an execution with what it ran for, how it stands and when it started.
export interface ExecutionRow {
  id: string;
  flowName: string;
  status: FlowExecutionStatus;
  /** The execution's pill, the same on every page (lib/executionBadges). */
  badge: ExecutionBadge;
  target: TargetView;
  /** The PBI's or the task's title; null when the target is gone or deleted. */
  targetTitle: string | null;
  targetDeleted: boolean;
  startedAt: string;
}
