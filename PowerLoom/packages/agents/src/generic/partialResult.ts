import { ITEM_TEXT_LIMITS } from "@powerloom/core";
import type { localItem } from "@powerloom/db";
import type { AgentDeps } from "../models/AgentDeps";
import type { ResultDraft } from "../result/models/ResultDraft";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import { askUnderTask } from "./askUnderTask";
import { factsOfResult, summaryOfResult } from "./missingFacts";
import type { AskedQuestion } from "./models/AskedQuestion";
import type { PartialResultQuestion } from "./models/PartialResultQuestion";

type ItemRow = typeof localItem.$inferSelect;

const TITLE_MAX = 120;
const NOTHING_LISTED = "the result lists nothing; read it";
const NO_ACCEPT = "Accept isn't offered: a promised output or a required hand-off is missing.";

// PowerLoom's PartialResultAnswers applies the answer by these exact texts.
export const RERUN_PARTIAL = "Continue to finish it";
export const ACCEPT_PARTIAL = "Accept it as it is";
export const CANCEL_PARTIAL = "Cancel the task";

export function partialQuestionOf(result: ResultDraft, undelivered: string[], blockReason: string): PartialResultQuestion {
  return { done: summaryOfResult(result), undelivered, missing: factsOfResult(result), blockReason };
}

export function askAboutPartialResult(deps: Pick<AgentDeps, "db" | "powerloomUrl">, task: ItemRow, runId: number, partial: PartialResultQuestion): Promise<AskedQuestion | null> {
  return askUnderTask(deps, task, { runId, stepKey: "partial-result", title: titleOf(task.id), create: () => partialResultTask(task, partial, runId) });
}

export function partialResultTask(task: Pick<ItemRow, "id">, partial: PartialResultQuestion, runId: number): CreatedTask {
  const missing = [...partial.undelivered, ...partial.missing].join("; ") || NOTHING_LISTED;
  const isAcceptable = partial.undelivered.length === 0;
  const opening = [`${task.id} ran again and is still partial.`, ...(isAcceptable ? [] : [NO_ACCEPT])].join(" ");

  return {
    assignee: "user", kind: "question", title: titleOf(task.id),
    goal: `${opening} Done: ${partial.done}`.slice(0, ITEM_TEXT_LIMITS.question),
    doneWhen: "The choice is answered", outOfScope: null, effort: "lookup",
    reason: `Missing: ${missing}`.slice(0, ITEM_TEXT_LIMITS.why),
    evidence: [], blocking: true, dependsOn: [], options: optionsOf(isAcceptable), recommended: RERUN_PARTIAL,
    steps: [], form: null, docPath: null, handoff: null, partialResult: { runId, blockReason: partial.blockReason },
  };
}

function optionsOf(isAcceptable: boolean): string[] {
  return isAcceptable ? [RERUN_PARTIAL, ACCEPT_PARTIAL, CANCEL_PARTIAL] : [RERUN_PARTIAL, CANCEL_PARTIAL];
}

function titleOf(taskId: string): string {
  return `${taskId} ended partial`.slice(0, TITLE_MAX);
}
