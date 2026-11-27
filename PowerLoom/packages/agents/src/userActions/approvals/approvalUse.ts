import { localItem } from "@powerloom/db";
import { sql } from "drizzle-orm";
import { commitRunOutputs } from "../../outputs/commitRunOutputs";

// Run 0 belongs to no run, so no run's commit shares these step keys.
const NO_RUN = 0;
const USE_STEP_PREFIX = "action-approval-use:";

/** Whether the answer of the queried question was acted on. */
export const IS_APPROVAL_USED = sql<boolean>`exists(select 1 from agent_commit_step step where step.root_run_id = ${sql.raw(String(NO_RUN))} and step.step_key = ${USE_STEP_PREFIX}::text || ${localItem.id})`;

/**
 * Takes the question's answer for one use; false when it was taken before. The commit journal makes it once: PowerLoom takes
 * a step key one time, under a lock, and answers a repeat as replayed; the step itself writes no item.
 */
export async function useApprovalAnswer(powerloomUrl: string, questionId: string): Promise<boolean> {
  const nothing = { kind: "items", payload: { executionId: null, items: [] } };
  const { replayed } = await commitRunOutputs(powerloomUrl, NO_RUN, { rootRunId: NO_RUN, stepKey: `${USE_STEP_PREFIX}${questionId}` }, [nothing]);

  return !replayed;
}
