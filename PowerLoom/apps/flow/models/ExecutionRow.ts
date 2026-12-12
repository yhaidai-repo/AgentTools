import type { FlowExecutionStatus } from "@powerloom/db";
import type { ExecutionBadge } from "./ExecutionBadge";
import type { ExecutionGroup } from "./ExecutionGroup";
import type { TargetView } from "@/lib/views";

// One line of the Executions page: an execution with what it ran for, how it stands and when it started.
export interface ExecutionRow {
  id: string;
  flowName: string;
  status: FlowExecutionStatus;
  /** The execution's pill, the same on every page (lib/executionBadges). */
  badge: ExecutionBadge;
  target: TargetView;
  /** The PBI it runs for: its own, else its target task's. */
  pbiId: number | null;
  /** That PBI's title; null without a PBI or when the PBI is not in PowerLoom. */
  pbiTitle: string | null;
  /** The PBI's or the task's title; null when the target is gone or deleted. */
  targetTitle: string | null;
  targetDeleted: boolean;
  /** The execution that started it over; null while none did (then Resume is offered on a stopped one). */
  startedOverAs: string | null;
  startedAt: string;
  /** When it ended; null while it runs. */
  finishedAt: string | null;
  /** The newest start or end of a run of its tasks (its own start without runs); null unless it runs. */
  lastActivityAt: string | null;
  /** The group of the list it sits in (needs you, running, finished). */
  group: ExecutionGroup;
}
