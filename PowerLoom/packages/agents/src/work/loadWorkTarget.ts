import { pbiOwner, taskOwner, type SnapshotOwner } from "@powerloom/core";
import { localItem, workItem, type PowerLoomDb } from "@powerloom/db";
import { eq } from "drizzle-orm";
import type { WorkTarget } from "./models/WorkTarget";
import { rootTask } from "./rootTask";

type ItemRow = typeof localItem.$inferSelect;

// A task of a PBI works on the PBI, any other on its root task.
export async function loadWorkTarget(db: PowerLoomDb, task: ItemRow): Promise<WorkTarget> {
  if (task.pbiId === null) {
    return { kind: "task", root: await rootTask(db, task) };
  }

  const [pbi] = await db.select().from(workItem).where(eq(workItem.adoId, task.pbiId));

  if (!pbi) {
    throw new Error(`${task.id} belongs to PBI-${task.pbiId}, which is not in the database`);
  }

  return { kind: "pbi", pbi };
}

// Who owns the plan and build versions the task's run writes, without loading the PBI.
export async function workOwnerOf(db: PowerLoomDb, task: ItemRow): Promise<SnapshotOwner> {
  return task.pbiId === null ? taskOwner((await rootTask(db, task)).id) : pbiOwner(task.pbiId);
}
