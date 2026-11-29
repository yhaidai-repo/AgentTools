import { flowMarkersOf } from "@powerloom/core";
import { localItem, type PowerLoomDb } from "@powerloom/db";
import { and, eq } from "drizzle-orm";
import type { AgentDeps } from "../models/AgentDeps";
import { approvalOfTask } from "../questions/autoAnswer";
import { commitCreatedTasks } from "../taskCreation/commitCreatedTasks";
import type { AskedQuestion } from "./models/AskedQuestion";
import type { TaskQuestion } from "./models/TaskQuestion";

type ItemRow = typeof localItem.$inferSelect;

const ACTOR = "agent-runner";

// The question is written under the task and inside its flow execution, so the flow waits for it; the task's open one of the
// same title is reused. On Auto it is answered with its recommended option at once. Null when nothing was created (a cancelled execution).
export async function askUnderTask(deps: Pick<AgentDeps, "db" | "powerloomUrl">, task: ItemRow, question: TaskQuestion): Promise<AskedQuestion | null> {
  const { db } = deps;
  const earlier = await questionsOf(db, task, question.title);
  const open = earlier.find((item) => item.status === "open");

  if (open) {
    return { id: open.id, isAnswered: false };
  }

  const context = { pbiId: task.pbiId, vault: task.vault, parentTaskId: task.id, agent: ACTOR, runId: question.runId, depth: 0, docsVault: task.vault, flow: flowMarkersOf(task), approval: approvalOfTask(task.data) };
  const [id] = await commitCreatedTasks(db, deps.powerloomUrl, { rootRunId: question.runId, stepKey: question.stepKey }, context, [question.create(earlier.length)]);

  if (id === undefined) {
    return null;
  }

  const [row] = await db.select({ status: localItem.status }).from(localItem).where(eq(localItem.id, id));

  return { id, isAnswered: row?.status === "answered" };
}

function questionsOf(db: PowerLoomDb, task: ItemRow, title: string): Promise<{ id: string; status: string }[]> {
  return db.select({ id: localItem.id, status: localItem.status }).from(localItem).where(and(eq(localItem.parentId, task.id), eq(localItem.kind, "question"), eq(localItem.title, title)));
}
