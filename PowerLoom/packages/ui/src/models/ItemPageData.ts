import type { ItemPage } from "@powerloom/core";

// What a task's page shows: core's item page (the item with its uploads, runs, findings, hand-off and result sets) and the
// label of the agent that runs it now, for the running strip.
export interface ItemPageData extends ItemPage {
  /** The working agent's name; null while no run works on the task. */
  runningLabel: string | null;
}
