import type { PullRequestCheckout, RepoRef } from "@agenttools/runtime";
import { branchName } from "@powerloom/core";
import { rm } from "node:fs/promises";
import { dirname, join, posix } from "node:path";
import type { RepoAccess } from "../models/RepoAccess";
import type { TaskContext } from "../models/TaskContext";
import { repoFolderName, type CatalogRepoRef } from "../repos/agentRepos";
import type { ReviewRun } from "./models/ReviewRun";
import { LOCAL_REPO_ORIGIN, RUNNER_ORIGIN } from "./localRepoHead";
import { reviewCheckoutsRoot } from "./reviewCheckouts";

const DEFAULT_REPOS_MOUNT = "/repos";

type CheckedOutPullRequest = { id: number; origin: string; sourceRef: string; sourceCommit: string; targetRef: string };

// A runner review has no pull request to fetch: its head is the commit the caller pinned (pinRunnerBranch), checked out detached with the base
// fetched from origin. A local-repo review reads its branches from the repo's checkout in the repos folder, as a local repo's origin is, and as an
// Azure DevOps repo's origin is not: its branch may not be pushed (KI-043). Every other review is checked out from the refs the remote has.
export async function checkoutPullRequest(context: TaskContext, runId: number, repo: RepoRef, pr: CheckedOutPullRequest): Promise<PullRequestCheckout> {
  const { repoCache } = context.deps;
  const path = join(reviewCheckoutsRoot(context.deps, runId), repo.name);

  if (pr.origin === RUNNER_ORIGIN) {
    return repoCache.checkoutBranchHead(repo, { sourceCommit: pr.sourceCommit, base: branchName(pr.targetRef) }, path);
  }

  const from = pr.origin === LOCAL_REPO_ORIGIN ? localCheckoutFolder(context, repo) : null;

  return repoCache.checkoutPullRequest(repo, { id: pr.id, sourceRef: pr.sourceRef, targetRef: pr.targetRef }, path, from ?? undefined);
}

// The folder the API read the branch heads from: the repo's catalogue name under the repos mount. A repo cloned from that folder already (a local repo) fetches from its origin.
function localCheckoutFolder(context: TaskContext, repo: RepoRef): string | null {
  const folder = posix.join(context.deps.pcCheckouts?.folder.mount ?? DEFAULT_REPOS_MOUNT, (repo as CatalogRepoRef).catalogName ?? repo.name);

  return repo.remoteUrl === folder ? null : folder;
}

export async function removeCheckout(context: TaskContext, run: Pick<ReviewRun, "checkout" | "context">): Promise<void> {
  if (!run.checkout || !run.context) {
    return;
  }

  await context.deps.repoCache.removeCheckout(run.context.repo, run.checkout.path);
  await rm(dirname(run.checkout.path), { recursive: true, force: true });
}

// A review reads the PR's repo, so it needs Read repositories on and the repo enabled (user decision 2026-10-13).
export function reviewRepo(repos: RepoAccess, repoName: string): RepoRef {
  if (!repos.isOn) {
    throw new Error("a review reads the PR's repo: switch on Read repositories in this agent's Config");
  }

  const matches = repos.repos.filter((repo: CatalogRepoRef) => repo.catalogName !== undefined
    ? repo.catalogName.toLowerCase() === repoName.toLowerCase()
    : repo.name.toLowerCase() === repoFolderName(repoName).toLowerCase());
  if (matches.length !== 1) {
    throw new Error(`repo "${repoName}" is disabled in Settings or not in the vault's catalog; its PRs get no review`);
  }

  return matches[0];
}
