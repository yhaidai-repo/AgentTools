import { agentRun, type localItem, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, lt } from "drizzle-orm";
import type { PartialResultsData } from "../tasks/models/PartialResultsData";

type ItemRow = typeof localItem.$inferSelect;

// The count stands only while the task's last successful run before this one is the one it names: a run that ended any other
// way (done, waiting, blocked) starts a new chain, while a failed or stopped attempt in between doesn't.
export async function earlierPartialResults(db: PowerLoomDb, task: Pick<ItemRow, "id" | "data">, runId: number): Promise<number> {
  const recorded = (task.data as { partialResults?: PartialResultsData } | null)?.partialResults;

  if (!recorded) {
    return 0;
  }

  const [previous] = await db.select({ id: agentRun.id }).from(agentRun)
    .where(and(eq(agentRun.itemId, task.id), eq(agentRun.outcome, "success"), lt(agentRun.id, runId)))
    .orderBy(desc(agentRun.id)).limit(1);

  return previous?.id === recorded.runId ? recorded.count : 0;
}
