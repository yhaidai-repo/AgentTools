import type { FlowTaskRow } from "../flowSteps";

/** A node's task of one round. */
export interface FlowRoundTask {
  round: number;
  task: FlowTaskRow;
}
