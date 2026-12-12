import type { FlowExecutionStatus } from "@powerloom/db";
import type { ExecutionBadge } from "./ExecutionBadge";
import type { ExecutionProgress } from "./ExecutionProgress";
import type { TargetView } from "@/lib/views";
import type { BlockStep } from "./BlockStep";

// One execution on the Tasks page: its header and its steps in the order the flow runs them.
export interface ExecutionBlock {
  id: string;
  flowName: string;
  status: FlowExecutionStatus;
  waitsOnYou: boolean;
  /** The execution's pill, the same on every page (lib/executionBadges). */
  badge: ExecutionBadge;
  target: TargetView;
  targetTitle: string | null;
  targetDeleted: boolean;
  /** The execution that started it over; null while none did (then Resume is offered on a stopped one). */
  startedOverAs: string | null;
  startedAt: string;
  /** The latest of its start, its end and its tasks' changes: the page orders by it. */
  lastChangeAt: string;
  steps: BlockStep[];
  /** Done agent steps over the steps the execution reaches. */
  progress: ExecutionProgress;
}
