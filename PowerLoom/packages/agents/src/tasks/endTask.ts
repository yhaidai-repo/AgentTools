import { recordLogEntry, setItemStatus } from "@powerloom/core";
import { localItem, type PowerLoomDb } from "@powerloom/db";
import type { AgentDefinition } from "@agenttools/config";
import { eq } from "drizzle-orm";
import type { AgentDeps } from "../models/AgentDeps";
import type { AgentRunResult } from "../models/AgentRunResult";
import { askUserForGitIdentity } from "../gitIdentity/askUserForGitIdentity";
import { isMissingGitIdentity } from "../gitIdentity/gitIdentityProblem";
import { forgetConversations } from "../resume/forgetConversations";
import { holdProviderUntil, limitEnd } from "../limits/providerLimit";
import { numberOption } from "../stage";
import { MAX_LIMIT_RELEASES, isLimitLoop } from "./limitLoop";
import { releaseDependents } from "./waiting";
import { askUserAboutBlockedDraft } from "../techWriter/blockedDraft";

type ItemRow = typeof localItem.$inferSelect;

const ACTOR = "agent-runner";

// After the run: success → done (if the commit didn't close it already); usage limit → back to open without counting an
// attempt, and only the provider's agents held until the limit resets (a task stopped by a limit more than three times in a
// row with no success or Re-run between counts it as a failure, the provider still held); budget exceeded → blocked at once, since a retry
// would cost the same again (user decision 2026-10-13: Re-run after raising the budget); stopped in PowerLoom → blocked
// until the user Re-runs it; any other failure → one more attempt counted, back to open or, after `maxFailures`,
// blocked with its last error as the reason. A blocked draft-merge task also gives the user a task for its draft. A run
// with no git identity to commit under is blocked at once, and the user gets a task to set one.
export async function endTask(deps: AgentDeps, agent: AgentDefinition, task: ItemRow, result: AgentRunResult): Promise<void> {
  if (result.outcome === "success") {
    await forgetConversations(deps, agent.model.provider, task.id);
  }

  const [current] = await deps.db.select({ status: localItem.status }).from(localItem).where(eq(localItem.id, task.id));

  if (current?.status !== "in-progress") {
    return;
  }

  if (result.outcome === "success") {
    await setItemStatus(deps.db, task.id, "in-progress", "done", ACTOR, result.runId);
    await releaseDependents(deps.db, task.id, result.runId);

    return;
  }

  if (result.outcome === "rate-limited") {
    await endTaskStoppedByLimit(deps, agent, task, result);

    return;
  }

  // Stopped in PowerLoom: held for the user, who Re-runs it (the next run continues from what this one kept).
  if (result.outcome === "aborted") {
    await blockTask(deps.db, task, "Stopped in PowerLoom. Re-run it to continue from what the run kept, or Start over.", result.runId);

    return;
  }

  if (result.outcome === "budget-exceeded") {
    const reason = `Budget exceeded: the run cost more than ${agent.budgets.perRunUsd} USD. Raise ${agent.id}'s per-run budget or narrow the task, then Re-run.`;

    await blockTask(deps.db, task, reason, result.runId);
    await askUserAboutBlockedDraft(deps.db, task, reason);

    return;
  }

  if (isMissingGitIdentity(result.error)) {
    await blockForGitIdentity(deps, task, result.error ?? "", result.runId);

    return;
  }

  const status = await countFailure(deps.db, task, numberOption(agent, "maxFailures", 3), result.runId, result.error ?? "the run failed");

  if (status === "blocked") {
    await askUserAboutBlockedDraft(deps.db, task, result.error ?? "It failed too often.");
  }
}

// The provider is held until its limit resets whatever the task does. The task goes back to open without an attempt counted;
// one stopped by a limit again and again (no success or Re-run between) is counted as a failure instead, so a text that only
// looked like a limit can't keep it going back and forth.
async function endTaskStoppedByLimit(deps: AgentDeps, agent: AgentDefinition, task: ItemRow, result: AgentRunResult): Promise<void> {
  const limit = await holdProviderUntil(deps, agent.model.provider, await limitEnd(deps, agent.model.provider, result.rateLimitResetsAt, []));

  if (!await isLimitLoop(deps.db, task.id)) {
    await releaseTask(deps.db, task, limit.reason);

    return;
  }

  const looped = `${result.error ?? limit.reason} (stopped by a limit ${MAX_LIMIT_RELEASES + 1} times in a row with no successful run or Re-run between: counted as a failure)`;

  await endTask(deps, agent, task, { ...result, outcome: "failed", error: looped });
}

// A retry would find no identity either: the task waits for the user, who sets one and Re-runs it.
async function blockForGitIdentity(deps: AgentDeps, task: ItemRow, reason: string, runId: number | undefined): Promise<void> {
  await blockTask(deps.db, task, reason, runId);
  await askUserForGitIdentity(deps.powerloomUrl, task, reason, runId);
}

// The task goes back to the dispatcher without counting an attempt; the reason shows on the PBI page.
export async function releaseTask(db: PowerLoomDb, task: ItemRow, reason: string): Promise<void> {
  await db.update(localItem).set({ heldBy: [reason] }).where(eq(localItem.id, task.id));
  await setItemStatus(db, task.id, "in-progress", "open", ACTOR);
}

// Blocked with the reason on the task's and the PBI's pages; Re-run clears it.
export async function blockTask(db: PowerLoomDb, task: ItemRow, reason: string, runId: number | undefined): Promise<void> {
  await db.update(localItem).set({ heldBy: [reason] }).where(eq(localItem.id, task.id));
  await setItemStatus(db, task.id, "in-progress", "blocked", ACTOR, runId);
}

// An unexpected error (e.g. before the run started, so no run records it): counted like a failed run, unless the task
// was already ended. No run keeps its error, so the error log does, on the task (task_get and logs_read show it).
export async function failAfterError(db: PowerLoomDb, task: ItemRow, maxFailures: number, error: unknown): Promise<void> {
  const message = error instanceof Error ? error.message : String(error);
  const [current] = await db.select({ status: localItem.status }).from(localItem).where(eq(localItem.id, task.id));

  await recordLogEntry(db, { service: "runner", level: "error", message: `${task.id} failed before its run could start: ${message}`, taskId: task.id, pbiId: task.pbiId, vault: task.vault }).catch(() => undefined);

  if (current?.status === "in-progress") {
    await countFailure(db, task, maxFailures, undefined, message);
  }
}

// One more attempt: back to open, or blocked with the last error once `maxFailures` is reached (user, 2026-10-21: a
// blocked task says why).
async function countFailure(db: PowerLoomDb, task: ItemRow, maxFailures: number, runId: number | undefined, error: string): Promise<"blocked" | "open"> {
  const attempts = task.attempts + 1;

  await db.update(localItem).set({ attempts }).where(eq(localItem.id, task.id));

  if (attempts < maxFailures) {
    await setItemStatus(db, task.id, "in-progress", "open", ACTOR, runId);

    return "open";
  }

  await blockTask(db, task, `Failed ${attempts} times; the last error: ${error}`, runId);

  return "blocked";
}
