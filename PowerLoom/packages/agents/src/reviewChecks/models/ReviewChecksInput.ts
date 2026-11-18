import type { PullRequestCheckout } from "@agenttools/runtime";
import type { RepoCheck } from "@powerloom/core";
import type { DiffFile } from "../../review/models/DiffFile";
import type { CatalogRepoRef } from "../../repos/agentRepos";
import type { CheckLimits } from "./CheckLimits";

export interface ReviewChecksInput {
  runId: number;
  /** The PR's repo, as the review's repo tools hold it. */
  repo: CatalogRepoRef;
  checkout: PullRequestCheckout;
  /** The PR's changed files the checks cover (the review's scope). */
  files: DiffFile[];
  checks: RepoCheck[];
  limits: CheckLimits;
}
