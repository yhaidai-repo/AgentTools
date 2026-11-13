import type { localItem, PowerLoomDb } from "@powerloom/db";
import type { SnapshotOwner } from "../models/SnapshotOwner";
import { pbiOwner, taskOwner } from "../snapshots/snapshotOwner";
import { rootTask } from "./rootTask";

type ItemRow = typeof localItem.$inferSelect;

// Who owns the plan and build versions of a task's work, without loading the PBI: a task of a PBI works on the PBI, any
// other on its root task.
export async function workOwnerOf(db: PowerLoomDb, task: ItemRow): Promise<SnapshotOwner> {
  return task.pbiId === null ? taskOwner((await rootTask(db, task)).id) : pbiOwner(task.pbiId);
}
