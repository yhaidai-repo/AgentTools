import { setItemStatus } from "@powerloom/core";
import { localItem, type PowerLoomDb } from "@powerloom/db";
import { and, eq, inArray, ne, notInArray, sql } from "drizzle-orm";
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

// A task that finished done releases the tasks held only for it (KI-016): a blocked task that lists it in data.dependsOn,
// is held by that wait and has no other open dependency, goes back to open without a hold, so the dispatcher starts it instead of a person having to
// Re-run it. Returns the ids released.
export async function releaseDependents(db: PowerLoomDb, doneTaskId: string, runId: number | undefined): Promise<string[]> {
  const waiting = await db.select().from(localItem)
    .where(and(eq(localItem.status, "blocked"), sql`${localItem.data} -> 'dependsOn' @> ${JSON.stringify([doneTaskId])}::jsonb`));
  const released: string[] = [];

  for (const task of waiting) {
    if (isHeldByWaitingFor(task, doneTaskId) && await hasNoOpenDependency(db, task)) {
      await releaseDependent(db, task, doneTaskId, runId);
      released.push(task.id);
    }
  }

  return released;
}

// Only a hold recordWaiting wrote ("Waiting for X" or "<reason>: waiting for X"): a task blocked by a failure, a budget stop or a
// person keeps its own reason and stays blocked.
function isHeldByWaitingFor(task: ItemRow, doneTaskId: string): boolean {
  return task.heldBy.some((reason) => /waiting for/i.test(reason) && reason.includes(doneTaskId));
}

async function hasNoOpenDependency(db: PowerLoomDb, task: ItemRow): Promise<boolean> {
  return (await openItemsOf(db, dependenciesOf(task), task.id)).length === 0;
}

async function releaseDependent(db: PowerLoomDb, task: ItemRow, doneTaskId: string, runId: number | undefined): Promise<void> {
  await db.update(localItem).set({ heldBy: [] }).where(eq(localItem.id, task.id));
  await setItemStatus(db, task.id, "blocked", "open", "agent-runner", runId);
  console.log(`${task.id}: released, ${doneTaskId} is done`);
}
