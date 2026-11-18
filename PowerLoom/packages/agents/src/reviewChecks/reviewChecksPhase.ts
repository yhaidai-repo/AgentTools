import type { DiffScope } from "../review/models/DiffScope";
import type { ReviewMode } from "../betterReview/models/ReviewMode";
import type { TaskContext } from "../models/TaskContext";
import { checkLimitsOf, reviewChecksGranted } from "./reviewChecksGrant";
import type { CheckReport } from "./models/CheckReport";
import type { ReviewChecksPhase } from "./models/ReviewChecksPhase";
import { repoChecksOf } from "./repoChecksOf";
import { runReviewChecks } from "./reviewChecksEngine";

/** A follow-up with no code changed since the last review (it was queued for other reviewers' comments): there is nothing new to check. */
export function isCommentsOnly(mode: ReviewMode, scope: DiffScope): boolean {
  return mode.kind === "follow-up" && scope.reviewed.length === 0;
}

/**
 * The checks of a review run, or null when it runs none: the agent's Config does not grant them, or no code changed. A repo with no check commands and no build command
 * has an empty report. Any problem is a skipped check in the report, never an error of the review.
 */
export async function reviewChecksFor(context: TaskContext, phase: ReviewChecksPhase): Promise<CheckReport | null> {
  if (!reviewChecksGranted(context.agent) || isCommentsOnly(phase.mode, phase.scope)) {
    return null;
  }

  try {
    const checks = await repoChecksOf(context.deps.db, phase.vault, phase.repoName);

    return await runReviewChecks(context.deps, { runId: phase.runId, repo: phase.repo, checkout: phase.checkout, files: phase.prFiles, checks, limits: checkLimitsOf(context.agent) });
  } catch (error) {
    return { checks: [{ name: "checks", skipped: `could not run: ${error instanceof Error ? error.message : String(error)}`, added: 0, truncated: false }], findings: [], omitted: 0, notes: [] };
  }
}
