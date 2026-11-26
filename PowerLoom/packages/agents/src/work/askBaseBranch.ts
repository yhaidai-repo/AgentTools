import { ITEM_TEXT_LIMITS, flowMarkersOf } from "@powerloom/core";
import { localItem, type PowerLoomDb } from "@powerloom/db";
import { and, eq, sql } from "drizzle-orm";
import type { AgentDeps } from "../models/AgentDeps";
import { BASE_BRANCH_FIELD, BASE_QUESTION_FORM } from "../questions/baseBranchQuestion";
import { approvalOfTask } from "../questions/autoAnswer";
import { commitCreatedTasks } from "../taskCreation/commitCreatedTasks";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";

type ItemRow = typeof localItem.$inferSelect;

const ACTOR = "agent-runner";
const TITLE_MAX = 120;

// A hot-fix whose base nobody said (KI-024): PowerLoom asks a person, from code, wherever a run finds it (planning or implementation), and
// the task waits for the answer. One open question per PBI: a re-run, or the next task, waits for the one already asked. Returns its id;
// null when nothing was created (a cancelled execution).
export async function askBaseBranch(deps: Pick<AgentDeps, "db" | "powerloomUrl">, task: ItemRow, runId: number, reason: string, fetcher?: typeof fetch): Promise<string | null> {
  const open = await openBaseQuestion(deps.db, task);

  if (open !== null) {
    return open;
  }

  const context = { pbiId: task.pbiId, vault: task.vault, parentTaskId: task.id, agent: ACTOR, runId, depth: 0, docsVault: task.vault, flow: flowMarkersOf(task), approval: approvalOfTask(task.data) };
  const [id] = await commitCreatedTasks(deps.db, deps.powerloomUrl, { rootRunId: runId, stepKey: "base-branch" }, context, [baseBranchQuestion(task, reason)], fetcher);

  return id ?? null;
}

// No recommended option and no defaults: a guessed release is never a base, so an Auto run never answers it either.
export function baseBranchQuestion(task: Pick<ItemRow, "id" | "pbiId">, reason: string): CreatedTask {
  const subject = task.pbiId === null ? task.id : `PBI-${task.pbiId}`;

  return {
    assignee: "user", kind: "question", title: `Which branch is the ${subject} hot-fix built from?`.slice(0, TITLE_MAX),
    goal: `Say the release branch the hot-fix is built from and that release's DB script folder. ${task.id} waits for it.`.slice(0, ITEM_TEXT_LIMITS.question),
    doneWhen: "The base branch and the script folder are answered", outOfScope: null, effort: "lookup",
    reason: reason.slice(0, ITEM_TEXT_LIMITS.why),
    evidence: [], blocking: true, dependsOn: [], options: [], recommended: null,
    steps: [], form: BASE_QUESTION_FORM, docPath: null, handoff: null,
  };
}

async function openBaseQuestion(db: PowerLoomDb, task: ItemRow): Promise<string | null> {
  if (task.pbiId === null) {
    return null;
  }

  const asksBase = sql`${localItem.data}->'form'->'fields' @> ${JSON.stringify([{ id: BASE_BRANCH_FIELD }])}::jsonb`;
  const [open] = await db.select({ id: localItem.id }).from(localItem).where(and(eq(localItem.pbiId, task.pbiId), eq(localItem.kind, "question"), eq(localItem.status, "open"), asksBase));

  return open?.id ?? null;
}
