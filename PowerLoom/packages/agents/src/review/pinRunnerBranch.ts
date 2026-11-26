import type { RepoCache, RepoRef } from "@agenttools/runtime";
import type { pullRequest } from "@powerloom/db";
import { branchName } from "@powerloom/core";
import type { BranchReaderOf } from "../pcCheckouts/models/BranchReaderOf";
import type { BranchSourceReader } from "../pcCheckouts/models/BranchSourceReader";
import type { PinnedBranchHead } from "./models/PinnedBranchHead";
import { RUNNER_ORIGIN } from "./localRepoHead";

type PullRequestRow = typeof pullRequest.$inferSelect;

// A runner review's branch is not pushed, so no sync keeps its head: each run reads the branch where the runner has it (the local copy when it
// has the newer commits) and reviews that commit. With Read PC checkouts ticked, `readerOf` reads it (a PC checkout, uncommitted edits). Any other
// review is returned as it is.
export async function pinRunnerBranch(repoCache: RepoCache, repo: RepoRef, pr: PullRequestRow, readerOf: BranchReaderOf | null = null): Promise<PinnedBranchHead> {
  if (pr.origin !== RUNNER_ORIGIN) {
    return { pr, note: null };
  }

  const branch = branchName(pr.sourceRef);

  return readerOf === null ? pinToRunnerCopy(repoCache, repo, pr, branch) : pinToSource(repoCache, repo, pr, branch, readerOf(branch));
}

async function pinToRunnerCopy(repoCache: RepoCache, repo: RepoRef, pr: PullRequestRow, branch: string): Promise<PinnedBranchHead> {
  const head = await repoCache.refs.resolve(repo.name, branch);

  return { pr: { ...pr, sourceCommit: head.commit }, note: head.note ? noticeOf(branch, head.note) : null };
}

async function pinToSource(repoCache: RepoCache, repo: RepoRef, pr: PullRequestRow, branch: string, read: BranchSourceReader): Promise<PinnedBranchHead> {
  const runner = await repoCache.refs.resolve(repo.name, branch).catch(() => null);
  const source = await read(runner);

  if (source === null) {
    throw new Error(`${branch} can't be read: neither PowerLoom's clone of ${repo.name}, its origin nor the PC checkout the task names has it.`);
  }

  const notes = [...(source.kind === "runner" && runner?.note ? [noticeOf(branch, runner.note)] : []), ...source.notes];

  return { pr: { ...pr, sourceCommit: source.commit }, note: notes.length > 0 ? notes.join("\n") : null };
}

function noticeOf(branch: string, note: string): string {
  return `Note: ${branch} is read from PowerLoom's own clone of the repo (${note}); it may differ from what is on the remote.`;
}
