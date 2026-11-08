import type { FlowExecution } from "./FlowExecution";
import type { FlowExecutionRun } from "./FlowExecutionRun";

// What flow.execution answers: the execution with the steps it carries, plus what the Flow app's execution page adds to
// follow it: every run of the execution's tasks, with its result, and the runs that are going on now.
export interface FlowExecutionDetail extends FlowExecution {
  /** Every agent run of the execution's tasks (a node's own task or one an agent created inside it), oldest first. */
  runs: FlowExecutionRun[];
  /** The ids of the runs in progress (outcome running): the page's current run; empty once none runs. */
  currentRunIds: number[];
}
