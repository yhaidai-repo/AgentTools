import type { PullRequestCheckout, RepoRef } from "@agenttools/runtime";
import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { RepoAccess } from "../models/RepoAccess";
import type { TaskContext } from "../models/TaskContext";
import { repoFolderName, type CatalogRepoRef } from "../repos/agentRepos";
import type { ReviewRun } from "./models/ReviewRun";
import { reviewCheckoutsRoot } from "./reviewCheckouts";

export async function checkoutPullRequest(context: TaskContext, runId: number, repo: RepoRef, pr: { id: number; sourceRef: string; targetRef: string }): Promise<PullRequestCheckout> {
  return context.deps.repoCache.checkoutPullRequest(repo, { id: pr.id, sourceRef: pr.sourceRef, targetRef: pr.targetRef }, join(reviewCheckoutsRoot(context.deps, runId), repo.name));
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
