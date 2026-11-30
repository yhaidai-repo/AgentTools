import { runConfigOf } from "@powerloom/core";
import type { localItem } from "@powerloom/db";

type ItemRow = typeof localItem.$inferSelect;

export const REVIEW_TASK_TYPE = "review";

// A review without a pull request reads its PBI's work branch: a required one on a task without a PBI could only block later.
export function reviewWithoutPbiProblem(task: Pick<ItemRow, "data" | "pbiId">): string | null {
  const isImpossible = task.pbiId === null && runConfigOf(task.data).mustHandOff.includes(REVIEW_TASK_TYPE);

  return isImpossible ? "The implementation can't start: its run requires a hand-off to review, but a review reads a PBI's work branch and this task has no PBI. Remove the required review from the flow or the task, or build it on a PBI, then Continue." : null;
}
