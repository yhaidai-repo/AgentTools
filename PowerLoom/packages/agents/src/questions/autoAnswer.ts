import { runConfigOf, type ApprovalMode } from "@powerloom/core";
import { asksBaseBranch } from "./baseBranchQuestion";
import type { AutoAnswerable } from "./models/AutoAnswerable";
import { suggestedDefaultOf } from "./suggestedDefault";

const ACTOR = "auto";

/** The approval mode of the task that asks: its run config's, ask when it has none. */
export function approvalOfTask(taskData: unknown): ApprovalMode {
  return runConfigOf(taskData).approval;
}

export function assumptionText(suggestion: string): string {
  return `Auto: took the suggested default "${suggestion}" as a stated assumption. Change it by answering again or in the next task.`;
}

// On Auto a question with a suggested default goes on with it; one without, or one for a hot-fix's base, waits for a person. This is what closes it, for PowerLoom to
// apply when it writes the item: the assumption (data.assumption), the answer the readers know (data.answer.by is "auto") and the
// resolution. PowerLoom changes the status through its one status path, so the hand-off that carries the item closes too.
export function answerSpecOf(approval: ApprovalMode, question: AutoAnswerable): { resolution: string; data: object } | null {
  const suggested = approval === "auto" && !waitsForPerson(question) ? suggestedDefaultOf(question) : null;

  if (suggested === null) {
    return null;
  }

  const comment = assumptionText(suggested.summary);

  return { resolution: comment, data: { assumption: { option: suggested.summary, by: ACTOR }, answer: { values: suggested.values, comment, by: ACTOR, at: new Date().toISOString() } } };
}

function waitsForPerson(question: AutoAnswerable): boolean {
  return question.userDecides === true || asksBaseBranch(question);
}
