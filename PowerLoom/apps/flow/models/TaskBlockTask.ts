import type { FlowTaskRow } from "@powerloom/core/src/flowSteps";
import type { StepRun } from "./StepRun";

// A task of an execution as the Tasks page's query returns it: what core's flowStepsOf needs to find the steps, plus
// what a row shows.
export interface TaskBlockTask {
  id: string;
  kind: string;
  status: FlowTaskRow["status"];
  assignee: string;
  /** Why the dispatcher has not started an agent task yet (core's taskBucket reads it). */
  heldBy: string[];
  parentId: string | null;
  title: string;
  /** The node the task belongs to (data.flowNodeId; a finding's is its task's): a human item follows that node's step. */
  nodeId: string | null;
  /** Only the keys flowStepsOf reads of `local_item.data`: the node's own task key and the reviews it waits behind; whether the item is a fact proposal (core's factProposalSql) and whether the Coordinator decides it (core's coordinatorHandOffSql). */
  data: { key: unknown; dependsOn: unknown; factProposal?: boolean; coordinatorHandOff?: boolean };
  updatedAt: string;
  /** The newest start or end of one of its runs; null without runs. */
  lastRunAt: string | null;
  /** Newest first. */
  runs: StepRun[];
}
