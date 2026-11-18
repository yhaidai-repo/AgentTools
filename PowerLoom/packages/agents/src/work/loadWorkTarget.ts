import { rootTask } from "@powerloom/core";
import { localItem, workItem, type PowerLoomDb } from "@powerloom/db";
import { eq } from "drizzle-orm";
import type { WorkTarget } from "./models/WorkTarget";
import { pbiWorkBranch } from "./pbiWorkBranch";

export { workOwnerOf } from "@powerloom/core";

type ItemRow = typeof localItem.$inferSelect;

// A task of a PBI works on the PBI, any other on its root task.
export async function loadWorkTarget(deps: { db: PowerLoomDb; powerloomUrl: string }, task: ItemRow): Promise<WorkTarget> {
  const { db } = deps;

  if (task.pbiId === null) {
    return { kind: "task", root: await rootTask(db, task) };
  }

  const [pbi] = await db.select().from(workItem).where(eq(workItem.adoId, task.pbiId));

  if (!pbi) {
    throw new Error(`${task.id} belongs to PBI-${task.pbiId}, which is not in the database`);
  }

  return { kind: "pbi", pbi, branch: await pbiWorkBranch(deps, pbi) };
}
