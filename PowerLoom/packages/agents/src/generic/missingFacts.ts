import { ITEM_TEXT_LIMITS, flowMarkersOf, splitResultBody } from "@powerloom/core";
import { localItem, type PowerLoomDb } from "@powerloom/db";
import type { AgentDeps } from "../models/AgentDeps";
import { and, eq } from "drizzle-orm";
import type { ResultDraft } from "../result/models/ResultDraft";
import { approvalOfTask } from "../questions/autoAnswer";
import { commitCreatedTasks } from "../taskCreation/commitCreatedTasks";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";

type ItemRow = typeof localItem.$inferSelect;

const ACTOR = "agent-runner";
const TITLE_MAX = 120;
const MAX_FACTS = 5;
const MAX_ASSUMPTIONS = 2;
const GO_ON = "Go on with stated assumptions";
const WAIT = "Stop until I provide the facts";
const LEADING_STATUS = /^(blocked|partial|complete)\s*[:\-–]\s*/i;
const BULLET = /^\s*(?:[-*]|\d+[.)])\s+(.*\S)\s*$/;

/** The question a run that ended blocked with nothing to wait for becomes (KI-016): what is missing, and a choice. */
export interface MissingFactsQuestion {
  summary: string;
  facts: string[];
  /** Only the user may answer it: the run left a choice of theirs open. */
  userDecides?: boolean;
}

/** The one-line summary of a result: its first line without a heading mark or a leading "Blocked:" (the reason shows once). */
export function summaryOfResult(result: ResultDraft): string {
  const line = result.body.split("\n").find((text) => text.trim().length > 0) ?? "";

  return line.trim().replace(/^#+\s*/, "").replace(LEADING_STATUS, "").trim();
}

/** What the result lists as missing: its first bullet lines, short. */
export function factsOfResult(result: ResultDraft): string[] {
  return splitResultBody(result.body).summary.split("\n").flatMap((line) => BULLET.exec(line)?.[1] ?? []).map((fact) => fact.replace(/\s+/g, " ").slice(0, 100)).slice(0, MAX_FACTS);
}

export function missingFactsOf(result: ResultDraft): MissingFactsQuestion {
  return { summary: summaryOfResult(result), facts: factsOfResult(result) };
}

function titleOf(taskId: string): string {
  return `${taskId} lacks facts to go on`.slice(0, TITLE_MAX);
}

// A person gets one question for the task (inside its flow execution, so the flow waits for it): the facts it lacks and
// the choice to go on with assumptions, the recommended option while the task hasn't gone on that way too often. On
// Auto the recommended option is taken at once. Returns the question's id and whether it is answered already; null when nothing was created (a cancelled execution).
export async function askAboutMissingFacts(deps: Pick<AgentDeps, "db" | "powerloomUrl">, task: ItemRow, runId: number, missing: MissingFactsQuestion): Promise<{ id: string; isAnswered: boolean } | null> {
  const { db } = deps;
  const earlier = await questionsOf(db, task);
  const open = earlier.find((item) => item.status === "open");

  if (open) {
    return { id: open.id, isAnswered: false };
  }

  const created = missingFactsTask(task, missing, earlier.length < MAX_ASSUMPTIONS);
  const context = { pbiId: task.pbiId, vault: task.vault, parentTaskId: task.id, agent: ACTOR, runId, depth: 0, docsVault: task.vault, flow: flowMarkersOf(task), approval: approvalOfTask(task.data) };
  const [id] = await commitCreatedTasks(db, deps.powerloomUrl, { rootRunId: runId, stepKey: "missing-facts" }, context, [created]);

  if (id === undefined) {
    return null;
  }

  const [row] = await db.select({ status: localItem.status }).from(localItem).where(eq(localItem.id, id));

  return { id, isAnswered: row?.status === "answered" };
}

function questionsOf(db: PowerLoomDb, task: ItemRow): Promise<{ id: string; status: string }[]> {
  return db.select({ id: localItem.id, status: localItem.status }).from(localItem).where(and(eq(localItem.parentId, task.id), eq(localItem.kind, "question"), eq(localItem.title, titleOf(task.id))));
}

export function missingFactsTask(task: Pick<ItemRow, "id">, missing: MissingFactsQuestion, mayRecommend: boolean): CreatedTask {
  const listed = missing.facts.length > 0 ? missing.facts.join("; ") : missing.summary;

  return {
    assignee: "user", kind: "question", title: titleOf(task.id),
    goal: `${task.id} ended without the facts it needs: ${missing.summary}`.slice(0, ITEM_TEXT_LIMITS.question),
    doneWhen: "The choice is answered", outOfScope: null, effort: "lookup",
    reason: `Missing: ${listed}`.slice(0, ITEM_TEXT_LIMITS.why),
    evidence: [], blocking: true, dependsOn: [], options: [GO_ON, WAIT], recommended: mayRecommend ? GO_ON : null,
    steps: [], form: null, docPath: null, handoff: null, userDecides: missing.userDecides,
  };
}
