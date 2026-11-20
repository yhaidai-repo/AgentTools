import { localItem, type PowerLoomDb } from "@powerloom/db";
import { and, inArray } from "drizzle-orm";

const STILL_WORKED_ON = ["open", "in-progress", "blocked", "draft"] as const;

// The hand-over tasks still being worked on: a closed, answered, dismissed or deleted one (or one that is gone) no longer needs its worktree held.
export async function openHandOvers(db: PowerLoomDb, ids: readonly string[]): Promise<ReadonlySet<string>> {
  const rows = await db.select({ id: localItem.id }).from(localItem).where(and(inArray(localItem.id, [...ids]), inArray(localItem.status, STILL_WORKED_ON)));

  return new Set(rows.map((row) => row.id));
}
