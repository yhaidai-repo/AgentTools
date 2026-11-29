import { assignableTypes, runConfigOf } from "@powerloom/core";
import type { localItem } from "@powerloom/db";
import { FIX_TASK_TYPE } from "../fix/fixTaskType";
import { REVIEW_TASK_TYPE } from "../implementation/reviewStep";

type ItemRow = typeof localItem.$inferSelect;

/** The task types a run of the task may create. A fix run takes no review from its agent: write_fix_result is its hand-over. */
export function assignableTypesOf(task: Pick<ItemRow, "data" | "kind">, canAssign: readonly string[]): string[] {
  const own = task.kind === FIX_TASK_TYPE ? canAssign.filter((type) => type !== REVIEW_TASK_TYPE) : canAssign;

  return assignableTypes(runConfigOf(task.data), own);
}
