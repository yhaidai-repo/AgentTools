import { handoff, localItem, type PowerLoomDb } from "@powerloom/db";
import { and, eq } from "drizzle-orm";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import { isBlockingQuestion } from "../work/workStop";

/** The texts of the blocking questions the task asked a person: this run's, and those of its earlier runs, answered or not. */
export async function askedQuestionsOf(db: PowerLoomDb, taskId: string, thisRun: readonly CreatedTask[]): Promise<string[]> {
  const asking = thisRun.filter(isBlockingQuestion).map((task) => `${task.title}\n${task.goal}\n${task.handoff?.package.body ?? ""}`);
  const earlier = await db
    .select({ title: localItem.title, body: localItem.body, package: handoff.body })
    .from(handoff)
    .innerJoin(localItem, eq(localItem.id, handoff.toItemId))
    .where(and(eq(handoff.fromTaskId, taskId), eq(handoff.intent, "ask"), eq(localItem.kind, "question")));

  return [...asking, ...earlier.map((row) => `${row.title}\n${row.body ?? ""}\n${row.package}`)];
}
