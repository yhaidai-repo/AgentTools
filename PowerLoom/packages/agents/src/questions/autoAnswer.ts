import { runConfigOf, type ApprovalMode } from "@powerloom/core";
import { isRisky } from "./riskyWords";
import type { AutoAnswerable } from "./models/AutoAnswerable";

const ACTOR = "auto";

/** The approval mode of the task that asks: its run config's, ask when it has none. */
export function approvalOfTask(taskData: unknown): ApprovalMode {
  return runConfigOf(taskData).approval;
}

// On Auto (KI-011) an agent takes the recommended option of its question itself and goes on; only a question without a safe
// recommendation waits for a person. Safe: the agent marked it safeToAssume, it is one of the options, the question has no form, and neither
// the option nor the question names something risky (riskyWords).
export function autoChoiceOf(approval: ApprovalMode, question: AutoAnswerable): string | null {
  const recommended = question.recommended?.trim();

  if (approval !== "auto" || !recommended || question.form || question.safeToAssume !== true) {
    return null;
  }

  const option = question.options.find((candidate) => candidate.trim().toLowerCase() === recommended.toLowerCase()) ?? null;

  return option === null || isRisky(option) || isRisky(question.text ?? "") ? null : option;
}

export function assumptionText(option: string): string {
  return `Auto: took the recommended option "${option}" as a stated assumption. Change it by answering again or in the next task.`;
}

// What closes a question as answered with the recommended option, for PowerLoom to apply when it writes the question: the assumption
// (data.assumption) and the answer the readers know (data.answer.by is "auto"), and the resolution. PowerLoom changes the status through
// its one status path, so the hand-off that carries the question closes too. Null when the question waits for a person.
export function answerSpecOf(approval: ApprovalMode, question: AutoAnswerable): { resolution: string; data: object } | null {
  const option = autoChoiceOf(approval, question);

  if (option === null) {
    return null;
  }

  const comment = assumptionText(option);

  return { resolution: comment, data: { assumption: { option, by: ACTOR }, answer: { values: {}, comment, by: ACTOR, at: new Date().toISOString() } } };
}
