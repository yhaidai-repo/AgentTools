import { localItem, type PowerLoomDb } from "@powerloom/db";
import { and, eq, inArray, ne, notInArray } from "drizzle-orm";
import type { ClosedItem } from "./models/ClosedItem";
import type { WaitingTaskData } from "./models/WaitingTaskData";
import { addRunOutputs } from "./runOutputs";

type ItemRow = typeof localItem.$inferSelect;

const OPEN_STATUSES = ["open", "in-progress", "blocked", "draft"] as const;

export function dependenciesOf(task: ItemRow): string[] {
  return (task.data as WaitingTaskData | null)?.dependsOn ?? [];
}

// The task waits for what its run created (user decision 2026-10-14): the ids join data.dependsOn, which the
// dispatcher checks before starting it again, and the task and the run say so (with the writer's reason, when it has one).
export async function recordWaiting(db: PowerLoomDb, task: ItemRow, runId: number, createdIds: string[], reason: string | null = null): Promise<void> {
  const dependsOn = [...new Set([...dependenciesOf(task), ...createdIds])];
  const waiting = reason ? `${reason}: waiting for ${createdIds.join(", ")}` : `Waiting for ${createdIds.join(", ")}`;

  await db.update(localItem).set({ data: { ...(task.data as object), dependsOn }, heldBy: [waiting] }).where(eq(localItem.id, task.id));
  await addRunOutputs(db, runId, [waiting]);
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

// Everything the run named to wait for is closed already: the task goes back to open without a hold, so the dispatcher
// starts it again and its next run reads what closed, instead of a person having to Re-run it.
export async function recordReleased(db: PowerLoomDb, task: ItemRow, runId: number, closedIds: string[]): Promise<void> {
  const released = `Nothing to wait for: ${closedIds.join(", ")} closed already; the task runs again`;

  await db.update(localItem).set({ heldBy: [] }).where(eq(localItem.id, task.id));
  await addRunOutputs(db, runId, [released]);
}
