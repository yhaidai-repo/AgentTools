import { localItem, type PowerLoomDb } from "@powerloom/db";
import { and, inArray, ne, notInArray } from "drizzle-orm";
import type { ClosedItem } from "./models/ClosedItem";
import type { WaitingTaskData } from "./models/WaitingTaskData";

type ItemRow = typeof localItem.$inferSelect;

const OPEN_STATUSES = ["open", "in-progress", "blocked", "draft"] as const;

export function dependenciesOf(task: ItemRow): string[] {
  return (task.data as WaitingTaskData | null)?.dependsOn ?? [];
}

// The named items that exist and aren't closed, the task itself left out: only those hold a task (PowerLoom's
// TaskDependencies counts the same statuses), so the dispatcher would start it at once for any other.
export async function openItemsOf(db: PowerLoomDb, ids: readonly string[], taskId: string): Promise<string[]> {
  if (ids.length === 0) {
    return [];
  }

  const rows = await db.select({ id: localItem.id }).from(localItem)
    .where(and(inArray(localItem.id, [...ids]), ne(localItem.id, taskId), inArray(localItem.status, OPEN_STATUSES)));

  return rows.map((row) => row.id);
}

// The named items that are closed already (done, answered, cancelled...): nothing to wait for.
export async function closedItemsOf(db: PowerLoomDb, ids: readonly string[]): Promise<ClosedItem[]> {
  if (ids.length === 0) {
    return [];
  }

  return db.select({ id: localItem.id, status: localItem.status }).from(localItem)
    .where(and(inArray(localItem.id, [...ids]), notInArray(localItem.status, [...OPEN_STATUSES])));
}
