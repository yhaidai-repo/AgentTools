import { rootPbiId } from "@powerloom/core";
import { workItem, type PowerLoomDb } from "@powerloom/db";
import { and, eq, isNull } from "drizzle-orm";
import { pbiBranch } from "./workTarget";

type PbiRow = typeof workItem.$inferSelect;

// The branch a PBI is planned and built on: the one stored at its first use, so a parent chain that changes later never
// moves the work; at first use, the branch of the top of its parents, stored then.
export async function pbiWorkBranch(db: PowerLoomDb, pbi: PbiRow): Promise<string> {
  if (pbi.workBranch) {
    return pbi.workBranch;
  }

  return storeWorkBranch(db, pbi.adoId, pbiBranch(await rootPbiId(db, pbi.adoId)));
}

// Two first runs may race: only the first update finds the branch unset, and both then read the one that won.
async function storeWorkBranch(db: PowerLoomDb, adoId: number, derived: string): Promise<string> {
  await db.update(workItem).set({ workBranch: derived }).where(and(eq(workItem.adoId, adoId), isNull(workItem.workBranch)));

  const [row] = await db.select({ workBranch: workItem.workBranch }).from(workItem).where(eq(workItem.adoId, adoId));

  return row?.workBranch ?? derived;
}
