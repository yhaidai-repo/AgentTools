import { runConfigOf, setItemStatus, type ApprovalMode } from "@powerloom/core";
import { localItem, type PowerLoomDb } from "@powerloom/db";
import { eq } from "drizzle-orm";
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

// Closes the question as answered with the recommended option, recorded as an assumption (data.assumption) with the
// answer the readers know (data.answer.by is "auto"). Through setItemStatus, so the hand-off that carries it closes too.
export async function takeRecommended(db: PowerLoomDb, itemId: string, option: string, runId: number | undefined): Promise<void> {
  const [item] = await db.select({ data: localItem.data }).from(localItem).where(eq(localItem.id, itemId));
  const comment = assumptionText(option);
  const answer = { values: {}, comment, by: ACTOR, at: new Date().toISOString() };

  await db.update(localItem).set({ resolution: comment, data: { ...(item?.data as object | null), assumption: { option, by: ACTOR }, answer } }).where(eq(localItem.id, itemId));
  await setItemStatus(db, itemId, "open", "answered", ACTOR, runId);
}

// A question just written: answered with its recommendation when the task that asked runs on Auto and the
// recommendation is safe. Returns whether it was answered.
export async function answerIfAuto(db: PowerLoomDb, itemId: string, approval: ApprovalMode, question: AutoAnswerable, runId: number | undefined): Promise<boolean> {
  const option = autoChoiceOf(approval, question);

  if (option === null) {
    return false;
  }

  await takeRecommended(db, itemId, option, runId);

  return true;
}
