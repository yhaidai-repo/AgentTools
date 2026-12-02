import type { PlanContent, PlanMode } from "@powerloom/db";

// Collected in memory during a run and written to the DB only if the run succeeds.
export interface PlanDraft {
  plan: { content: PlanContent; inspect: unknown } | null;
  /** The mode plan_mode chose; none means the large path, as before modes existed. */
  mode?: PlanMode;
}
