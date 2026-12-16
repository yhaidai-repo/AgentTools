import { localItem, type PowerLoomDb } from "@powerloom/db";
import { and, eq, inArray, like } from "drizzle-orm";
import { isEntryTask } from "./isEntryTask";
import type { OrchestratedCaller } from "./models/OrchestratedCaller";

// The statuses of a task that hold the entry waiting (the backend's TaskDependencies.Unsettled).
const UNSETTLED: readonly string[] = ["open", "in-progress", "blocked", "draft"];

/** The worker tasks the entry's task made in its execution that are not settled yet: a Coordinator woken to resolve what waits in the
 *  execution ends its run while some still work, and its task keeps waiting for them. None for a worker's task: the agent tasks it made
 *  are its own follow-ups (refinement's "Refine the PBI again with the answers" carries its work on), which its settlement reads by their
 *  hand-offs; waiting for one would run the worker again once it closed. */
export async function readOpenCalls(db: PowerLoomDb, caller: OrchestratedCaller): Promise<string[]> {
  if (!isEntryTask(caller)) {
    return [];
  }

  const rows = await db.select({ id: localItem.id }).from(localItem)
    .where(and(eq(localItem.parentId, caller.taskId), eq(localItem.flowExecutionId, caller.markers.flowExecutionId), like(localItem.assignee, "agent:%"), inArray(localItem.status, UNSETTLED as never)));

  return rows.map((row) => row.id);
}
