import { ITEM_TEXT_LIMITS, splitResultBody } from "@powerloom/core";
import type { localItem } from "@powerloom/db";
import type { AgentDeps } from "../models/AgentDeps";
import type { ResultDraft } from "../result/models/ResultDraft";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import { askUnderTask } from "./askUnderTask";
import type { AskedQuestion } from "./models/AskedQuestion";

type ItemRow = typeof localItem.$inferSelect;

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

// A person gets one question for the task: the facts it lacks and the choice to go on with assumptions, the recommended
// option while the task hasn't gone on that way too often.
export function askAboutMissingFacts(deps: Pick<AgentDeps, "db" | "powerloomUrl">, task: ItemRow, runId: number, missing: MissingFactsQuestion): Promise<AskedQuestion | null> {
  return askUnderTask(deps, task, { runId, stepKey: "missing-facts", title: titleOf(task.id), create: (earlierCount) => missingFactsTask(task, missing, earlierCount < MAX_ASSUMPTIONS) });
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
