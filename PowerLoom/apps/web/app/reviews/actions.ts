"use server";

import { addLocalReviewCommand, addReviewCommand, answerReviewCommentCommand, closeReviewCommand, createReviewFixTaskCommand, deleteReviewCommand, loadOpenFixTasks, queueReviewCommand, runAgentCommand, syncPullRequestsCommand } from "@powerloom/core";
import { revalidatePath } from "next/cache";
import { getAgentConfig } from "@/lib/agentConfig";
import { requireVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { fixAgentOf } from "@/lib/fixAgent";
import { runWebCommand } from "@/lib/commandContext";
import { formText } from "@/lib/formFields";
import type { ActionResult } from "@/models/ActionResult";
import { messageResult } from "@/lib/messageResult";

// PowerLoom checks the vault's pull requests; one vault's checks run one after the other.
export async function checkPullRequestsNow(): Promise<ActionResult> {
  return messageResult(await runWebCommand(syncPullRequestsCommand, { vault: await requireVault() }));
}

// The answer feeds the agent's next run on this PR (user decision 2026-10-02). An empty answer takes it back.
export async function answerComment(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const answered = await runWebCommand(answerReviewCommentCommand, { commentId: String(form.get("commentId") ?? ""), answer: formText(form, "answer") });

  if (!answered.ok) {
    return { ok: false, message: answered.error };
  }

  revalidatePath(`/reviews/${answered.value.prId}`);

  return { ok: true, message: answered.value.answered ? "Answer saved; the next review run reads it." : "Answer removed." };
}

// Local only: ADO isn't told (user decision 2026-10-02). Rerun reopens it.
export async function closeReviewAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const prId = Number(form.get("prId"));
  const result = messageResult(await runWebCommand(closeReviewCommand, { prId, reason: formText(form, "reason") }));

  revalidatePath(`/reviews/${prId}`);
  revalidatePath("/reviews");

  return result;
}

// The grid's bulk actions (user decision 2026-10-06): each selected review in turn; refusals are reported together.
export async function queueSelected(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return forSelected(form, "queued", queueReview);
}

// Add review (user decision 2026-10-21): the active PR of the branch, or a branch review without one.
export async function addReview(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const added = await runWebCommand(addReviewCommand, { vault: await requireVault(), repo: formText(form, "repo") ?? "", branch: formText(form, "branch") ?? "", targetBranch: formText(form, "targetBranch"), pbi: formText(form, "pbi") });

  revalidatePath("/reviews");

  return messageResult(added);
}

// Add local review (user decision 2026-10-25): a branch of a local repo against a base, without Azure DevOps.
export async function addLocalReview(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const added = await runWebCommand(addLocalReviewCommand, { vault: await requireVault(), repo: formText(form, "repo") ?? "", branch: formText(form, "branch") ?? "", baseBranch: formText(form, "baseBranch"), pbi: formText(form, "pbi") });

  revalidatePath("/reviews");

  return messageResult(added);
}

export async function closeSelected(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return forSelected(form, "closed", closeReview);
}

export async function deleteSelected(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  return forSelected(form, "deleted", deleteReview);
}

async function forSelected(form: FormData, done: string, act: (prId: number) => Promise<ActionResult>): Promise<ActionResult> {
  const ids = form.getAll("prId").map(Number).filter(Number.isInteger);

  if (ids.length === 0) {
    return { ok: false, message: "Select at least one review." };
  }

  const results = await Promise.all(ids.map(act));
  const problems = results.filter((result) => !result.ok).map((result) => result.message);

  return { ok: problems.length === 0, message: `${ids.length - problems.length} review(s) ${done}.${problems.length > 0 ? ` ${problems.join(" ")}` : ""}` };
}

// The review page's Close (no reason) and Delete (user decision 2026-10-06: the same actions on the grid and the review page).
export async function closeReview(prId: number): Promise<ActionResult> {
  const result = messageResult(await runWebCommand(closeReviewCommand, { prId, reason: null }));

  revalidatePath("/reviews");

  return result;
}

export async function deleteReview(prId: number): Promise<ActionResult> {
  const deleted = await runWebCommand(deleteReviewCommand, { prId });

  revalidatePath("/reviews");

  return deleted.ok ? { ok: true, message: `Review of PR ${prId} deleted.` } : { ok: false, message: deleted.error };
}

// The user starts every review (user decision 2026-10-02): a full review of the PR's current commit, earlier comments and
// answers included. The task goes to the pool; every enabled agent taking review tasks is started now (same as its
// schedule or "Run now"), and one of them claims it.
export async function queueReview(prId: number): Promise<ActionResult> {
  const queued = await runWebCommand(queueReviewCommand, { prId });

  revalidatePath(`/reviews/${prId}`);
  revalidatePath("/reviews");

  return messageResult(queued);
}

// One task for all of the review's open comments (user decision 2026-11-14): made by the user's click and started by the
// user too; PowerLoom's API picks the PR's source branch, there is no choice.
export async function createFixTask(prId: number): Promise<ActionResult> {
  const created = await runWebCommand(createReviewFixTaskCommand, { vault: await requireVault(), prId });

  revalidatePath(`/reviews/${prId}`);

  return messageResult(created);
}

// Start on the review's fix task (user decision 2026-11-14): the agent that takes fix tasks runs this one task, never the rest of
// its open tasks, and never because a schedule fired. Only the review's own open fix tasks can be started from its page.
export async function startFixTask(prId: number, taskId: string): Promise<ActionResult> {
  const tasks = await loadOpenFixTasks(getDb(), await requireVault(), prId);

  if (!tasks.some((task) => task.id === taskId)) {
    return { ok: false, message: `${taskId} is not an open fix task of this review.` };
  }

  const agent = fixAgentOf(await getAgentConfig().list());

  if (!agent) {
    return { ok: false, message: "No agent takes fix tasks." };
  }

  const started = await runWebCommand(runAgentCommand, { id: agent.id, taskId });

  revalidatePath(`/reviews/${prId}`);

  return messageResult(started);
}
