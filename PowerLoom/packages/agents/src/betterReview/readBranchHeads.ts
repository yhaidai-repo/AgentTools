import type { RepoCache, ResolvedRef } from "@agenttools/runtime";
import type { BranchSourceReader } from "../pcCheckouts/models/BranchSourceReader";
import { NO_WORK_BRANCH } from "./branchReviewPlace";
import type { BranchReviewPlace } from "./models/BranchReviewPlace";
import type { BranchHeadsResult } from "./models/BranchHeadsResult";

// The branch is read the way the repo tools read it: the local copy when it has the newer commits, else the remote's. The repo is held in the
// cache for the reads (a clone or refresh) and released after, like a run's own repos; no worktree is taken. A branch the clone doesn't have is
// no work yet; a base that can't be read stops the review with what failed. With Read PC checkouts ticked, `readSource` reads the branch (readBranchSource).
export async function readBranchHeads(repoCache: RepoCache, place: BranchReviewPlace, readSource: BranchSourceReader | null = null): Promise<BranchHeadsResult> {
  try {
    await repoCache.acquire([place.repo]);
  } catch (error) {
    return failed(`The review can't start: ${place.repo.name} can't be fetched: ${firstLine(error)}. Nothing was changed.`);
  }

  try {
    return await resolveBoth(repoCache, place, readSource);
  } finally {
    repoCache.release([place.repo]);
  }
}

async function resolveBoth(repoCache: RepoCache, place: BranchReviewPlace, readSource: BranchSourceReader | null): Promise<BranchHeadsResult> {
  const branch = await readBranch(repoCache, place, readSource);

  if (!branch) {
    return failed(NO_WORK_BRANCH);
  }

  const base = await repoCache.refs.resolve(place.repo.name, place.base).catch((error: unknown) => firstLine(error));

  return typeof base === "string" ? failed(`The review can't start: the base branch ${place.base} can't be read from ${place.repo.name}: ${base}.`) : { heads: { branch, base }, problem: null };
}

async function readBranch(repoCache: RepoCache, place: BranchReviewPlace, readSource: BranchSourceReader | null): Promise<ResolvedRef | null> {
  const runner = await repoCache.refs.resolve(place.repo.name, place.branch).catch(() => null);

  if (readSource === null) {
    return runner;
  }

  const source = await readSource(runner);

  return source === null ? null : { ref: place.branch, commit: source.commit };
}

function failed(problem: string): BranchHeadsResult {
  return { heads: null, problem };
}

function firstLine(error: unknown): string {
  return error instanceof Error ? error.message.split("\n")[0] : String(error);
}
