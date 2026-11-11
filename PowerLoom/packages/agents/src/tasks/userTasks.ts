import { workItem, type localItem, type PowerLoomDb } from "@powerloom/db";
import { eq } from "drizzle-orm";
import type { UserTaskData } from "./models/UserTaskData";

type ItemRow = typeof localItem.$inferSelect;

const CREATED_BY_USER = "user";

export const CHECK_EACH_CRITERION = "Your result says for each acceptance criterion: met or not met, with the evidence.";

// Tasks the user creates on the Tasks page (user decision 2026-10-14) carry one short instruction (the body). They have no
// acceptance criteria of their own (plan AB): the PBI's are the only ones, so a task with a PBI gets those.
export function isUserTask(task: ItemRow): boolean {
  return userTaskData(task).createdBy === CREATED_BY_USER;
}

// A user's task of a PBI answers the PBI's criteria; a task without a PBI has none to name.
export function pbiCriteriaLines(task: ItemRow): string[] {
  return isUserTask(task) && task.pbiId !== null ? [`Created by the user: the criteria are the PBI's acceptance criteria. ${CHECK_EACH_CRITERION}`] : [];
}

// The acceptance criteria of the task's PBI, or null for a task without a PBI or a PBI without criteria.
export async function pbiAcceptanceCriteria(db: PowerLoomDb, task: ItemRow): Promise<string | null> {
  if (task.pbiId === null) {
    return null;
  }

  const [pbi] = await db.select({ acceptanceCriteriaMd: workItem.acceptanceCriteriaMd }).from(workItem).where(eq(workItem.adoId, task.pbiId));

  return pbi?.acceptanceCriteriaMd ?? null;
}

// The PBI's criteria and the rule that the result answers each one; empty for tasks the user didn't create and when
// there are no criteria.
export function acceptanceCriteriaBlock(task: ItemRow, pbiCriteria: string | null): string {
  const criteria = pbiCriteria?.trim() ?? "";

  if (!isUserTask(task) || criteria === "") {
    return "";
  }

  return ["<acceptance-criteria>", criteria, "</acceptance-criteria>", CHECK_EACH_CRITERION].join("\n");
}

// For agents whose message is about a PBI or a note, not the task: what the user asked for and the PBI's criteria.
export function userRequestBlock(task: ItemRow, pbiCriteria: string | null): string {
  if (!isUserTask(task)) {
    return "";
  }

  const request = ["<user-request>", `Task ${task.id}: ${task.title}`, task.body ?? "", "</user-request>"].join("\n");

  return [request, acceptanceCriteriaBlock(task, pbiCriteria)].filter(Boolean).join("\n\n");
}

function userTaskData(task: ItemRow): UserTaskData {
  return (task.data ?? {}) as UserTaskData;
}
