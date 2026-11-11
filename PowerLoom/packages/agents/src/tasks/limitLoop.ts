import { agentRun, statusHistory, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, gt, sql } from "drizzle-orm";

// A task is stopped by a usage limit this many times in a row, with no successful run and no Re-run in between; the next
// limit stop counts as a normal failure (an attempt used up). A text that only looks like a limit would otherwise send the
// task back to open again and again.
export const MAX_LIMIT_RELEASES = 3;

// The task's latest runs since its last success or last Re-run (a person putting it back to open), the one just ended
// included: all stopped by a limit, and more than MAX_LIMIT_RELEASES of them. The streak is cut in the query, from the
// task's own history.
export async function isLimitLoop(db: PowerLoomDb, taskId: string): Promise<boolean> {
  const streakStart = sql`greatest(
    coalesce((select max(done.ended_at) from agent_run done where done.item_id = ${taskId} and done.outcome = 'success'), 'epoch'::timestamptz),
    coalesce((select max(${statusHistory.at}) from status_history where ${statusHistory.entityKind} = 'item' and ${statusHistory.entityId} = ${taskId} and ${statusHistory.actor} = 'human' and ${statusHistory.toStatus} = 'open'), 'epoch'::timestamptz))`;
  const latest = await db.select({ outcome: agentRun.outcome }).from(agentRun)
    .where(and(eq(agentRun.itemId, taskId), gt(agentRun.startedAt, streakStart)))
    .orderBy(desc(agentRun.id)).limit(MAX_LIMIT_RELEASES + 1);

  return latest.length > MAX_LIMIT_RELEASES && latest.every((run) => run.outcome === "rate-limited");
}
