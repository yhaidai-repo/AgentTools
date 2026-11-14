import { localItem, type PowerLoomDb } from "@powerloom/db";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { OpenFixTask } from "../models/OpenFixTask";

const OPEN_STATUSES = ["open", "in-progress", "blocked"] as const;

// The review's fix task that is still open, the oldest one: what its "Fix all in a task" made. The note's last line names the PR
// (`<!-- review-fix pr=... comments=... -->`), as PowerLoom's fix task API reads it. Null when there is none.
export async function loadOpenFixTask(db: PowerLoomDb, vault: string, prId: number): Promise<OpenFixTask | null> {
  const [task] = await db
    .select({ id: localItem.id, pbiId: localItem.pbiId, title: localItem.title, status: localItem.status })
    .from(localItem)
    .where(and(eq(localItem.kind, "fix"), eq(localItem.vault, vault), inArray(localItem.status, [...OPEN_STATUSES]), sql`${localItem.body} like ${`%<!-- review-fix pr=${prId} %`}`))
    .orderBy(asc(localItem.createdAt))
    .limit(1);

  return task ? { ...task, status: task.status as OpenFixTask["status"] } : null;
}
