import type { localItem } from "@powerloom/db";

type ItemRow = typeof localItem.$inferSelect;

/** The PC path of the checkout the task names (`data.pcCheckout`, set when it was created), or null. */
export function taskPcCheckout(task: Pick<ItemRow, "data">): string | null {
  const named = (task.data as { pcCheckout?: unknown } | null)?.pcCheckout;

  return typeof named === "string" && named.trim().length > 0 ? named.trim() : null;
}
