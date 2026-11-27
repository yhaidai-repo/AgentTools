import { localItem, type PowerLoomDb } from "@powerloom/db";
import { and, eq, inArray, sql } from "drizzle-orm";

/** The task's approval questions that still wait for an answer, whichever run or agent asked them. */
export async function readOpenApprovalIds(db: PowerLoomDb, vault: string, taskId: string): Promise<string[]> {
  const rows = await db
    .select({ openApprovalId: localItem.id })
    .from(localItem)
    .where(and(
      eq(localItem.vault, vault),
      eq(localItem.kind, "question"),
      inArray(localItem.status, ["open", "in-progress"]),
      sql`${localItem.data}->'actionApproval'->>'taskId' = ${taskId}`,
    ));

  return rows.map((row) => row.openApprovalId);
}
