import type { ItemPage } from "@powerloom/core";
import type { WorkTotals } from "./WorkTotals";

// What a task's page shows: core's item page (the item with its uploads, runs, findings, hand-off and result sets), the
// label of the agent that runs it now, for the running strip, and what its runs spent.
export interface ItemPageData extends ItemPage {
  /** The working agent's name; null while no run works on the task. */
  runningLabel: string | null;
  usage: WorkTotals;
}
