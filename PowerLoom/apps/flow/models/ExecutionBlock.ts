import type { FlowExecutionStatus } from "@powerloom/db";
import type { TargetView } from "@/lib/views";
import type { BlockStep } from "./BlockStep";

// One execution on the Tasks page: its header and its steps in the order the flow runs them.
export interface ExecutionBlock {
  id: string;
  flowName: string;
  status: FlowExecutionStatus;
  waitsOnYou: boolean;
  target: TargetView;
  targetTitle: string | null;
  targetDeleted: boolean;
  startedAt: string;
  /** The latest of its start, its end and its tasks' changes: the page orders by it. */
  lastChangeAt: string;
  steps: BlockStep[];
  /** Done agent steps over the steps the execution reaches. */
  progress: { done: number; total: number };
}
