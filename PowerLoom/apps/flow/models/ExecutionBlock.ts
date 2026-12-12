import type { FlowExecutionStatus } from "@powerloom/db";
import type { ExecutionBadge } from "./ExecutionBadge";
import type { ExecutionProgress } from "./ExecutionProgress";
import type { TargetView } from "@/lib/views";
import type { BlockStep } from "./BlockStep";
import type { HumanBlockStep } from "./HumanBlockStep";

// One execution on the Tasks page: its header and its steps in the order the flow runs them.
export interface ExecutionBlock {
  id: string;
  flowName: string;
  status: FlowExecutionStatus;
  /** The PBI the execution runs for; null for one on a task of none. */
  pbiId: number | null;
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
  /** The open questions and human tasks its running steps wait for (core's attention.waitingFor), listed before the steps; empty while none. */
  waitingFor: HumanBlockStep[];
  /** Resume is offered: a stopped execution, or a running one with a stopped step to pick up (executionRerun's gridActionsOffered). */
  offersContinue: boolean;
  steps: BlockStep[];
  /** Done agent steps over the steps the execution reaches. */
  progress: ExecutionProgress;
}
