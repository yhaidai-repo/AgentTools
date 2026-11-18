import type { TaskContext } from "../models/TaskContext";
import { checkLimitsOf, reviewChecksGranted } from "./reviewChecksGrant";
import type { CheckReport } from "./models/CheckReport";
import type { ReviewChecksPhase } from "./models/ReviewChecksPhase";
import { repoChecksOf } from "./repoChecksOf";
import { runReviewChecks } from "./reviewChecksEngine";

/**
 * The checks of a review run, or null when it runs none: the agent's Config does not grant them, or the head is the commit the last review saw. A repo with no check commands and no build command
 * has an empty report. Any problem is a skipped check in the report, never an error of the review.
 */
export async function reviewChecksFor(context: TaskContext, phase: ReviewChecksPhase): Promise<CheckReport | null> {
  if (!reviewChecksGranted(context.agent) || !phase.codeChanged) {
    return null;
  }

  try {
    const checks = await repoChecksOf(context.deps.db, phase.vault, phase.repoName);

    return await runReviewChecks(context.deps, { runId: phase.runId, repo: phase.repo, checkout: phase.checkout, files: phase.prFiles, checks, limits: checkLimitsOf(context.agent) });
  } catch (error) {
    return { checks: [{ name: "checks", skipped: `could not run: ${error instanceof Error ? error.message : String(error)}`, added: 0, truncated: false }], findings: [], omitted: 0, notes: [] };
  }
}
