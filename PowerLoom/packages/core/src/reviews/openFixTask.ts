import { localItem, type PowerLoomDb } from "@powerloom/db";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { OpenFixTask } from "../models/OpenFixTask";

const OPEN_STATUSES = ["open", "in-progress", "blocked"] as const;
const MARKER = /<!-- review-fix pr=\d+ comments=([^>]*?) -->/g;

// The review's fix tasks that are still open, the oldest first: what its "Fix all in a task" made (the API makes the next one straight away,
// so there can be several). The note's last line names the PR (`<!-- review-fix pr=... comments=... -->`), as PowerLoom's fix task API reads it.
export async function loadOpenFixTasks(db: PowerLoomDb, vault: string, prId: number): Promise<OpenFixTask[]> {
  const tasks = await db
    .select({ id: localItem.id, pbiId: localItem.pbiId, title: localItem.title, status: localItem.status, body: localItem.body })
    .from(localItem)
    .where(and(eq(localItem.kind, "fix"), eq(localItem.vault, vault), inArray(localItem.status, [...OPEN_STATUSES]), sql`${localItem.body} like ${`%<!-- review-fix pr=${prId} %`}`))
    .orderBy(asc(localItem.createdAt));

  return tasks.map((task) => ({ id: task.id, pbiId: task.pbiId, title: task.title, status: task.status as OpenFixTask["status"], entryIds: entryIdsIn(task.body) }));
}

// The comment and work item ids in the note's last marker.
function entryIdsIn(body: string | null): string[] {
  const last = [...(body ?? "").matchAll(MARKER)].at(-1);

  return last ? last[1].split(",").map((id) => id.trim()).filter(Boolean) : [];
}
