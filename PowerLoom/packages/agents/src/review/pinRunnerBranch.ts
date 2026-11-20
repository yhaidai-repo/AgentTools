import type { RepoCache, RepoRef } from "@agenttools/runtime";
import type { pullRequest } from "@powerloom/db";
import { branchName } from "@powerloom/core";
import type { PinnedBranchHead } from "./models/PinnedBranchHead";
import { RUNNER_ORIGIN } from "./localRepoHead";

type PullRequestRow = typeof pullRequest.$inferSelect;

// A runner review's branch is not pushed, so no sync keeps its head: each run reads the branch where the runner has it (the local copy when it
// has the newer commits) and reviews that commit. Any other review is returned as it is.
export async function pinRunnerBranch(repoCache: RepoCache, repo: RepoRef, pr: PullRequestRow): Promise<PinnedBranchHead> {
  if (pr.origin !== RUNNER_ORIGIN) {
    return { pr, note: null };
  }

  const branch = branchName(pr.sourceRef);
  const head = await repoCache.refs.resolve(repo.name, branch);

  return { pr: { ...pr, sourceCommit: head.commit }, note: head.note ? noticeOf(branch, head.note) : null };
}

function noticeOf(branch: string, note: string): string {
  return `Note: ${branch} is read from PowerLoom's own clone of the repo (${note}); it may differ from what is on the remote.`;
}
