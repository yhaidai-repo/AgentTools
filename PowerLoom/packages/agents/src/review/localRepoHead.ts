import type { pullRequest } from "@powerloom/db";

type PullRequestRow = typeof pullRequest.$inferSelect;

// A local repo's review (origin local-repo) and a runner review (origin runner, the PBI's work branch in the runner's clone) have no pull
// request and nothing syncs their branch: each run records the head it reviewed, so the page shows the commit and a re-run picks up what
// came since (user decision 2026-10-25).
export const LOCAL_REPO_ORIGIN = "local-repo";
export const RUNNER_ORIGIN = "runner";
// A GitHub pull request (its head is `refs/pull/<n>/head`; the GitHub check keeps it current).
export const GITHUB_ORIGIN = "github";

const MOVING_HEAD_ORIGINS = [LOCAL_REPO_ORIGIN, RUNNER_ORIGIN];

/** The PR row as the run saw it: a branch review's head moves to the commit the run checked out; `moveTo` is that commit for PowerLoom to store, null when the head stays. */
export function movedLocalRepoHead(pr: PullRequestRow, sourceCommit: string): { pr: PullRequestRow; moveTo: string | null } {
  if (!MOVING_HEAD_ORIGINS.includes(pr.origin) || pr.sourceCommit === sourceCommit) {
    return { pr, moveTo: null };
  }

  return { pr: { ...pr, sourceCommit }, moveTo: sourceCommit };
}
