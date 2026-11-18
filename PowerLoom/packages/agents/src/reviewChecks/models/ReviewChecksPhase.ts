import type { PullRequestCheckout } from "@agenttools/runtime";
import type { DiffFile } from "../../review/models/DiffFile";
import type { CatalogRepoRef } from "../../repos/agentRepos";
import type { DiffScope } from "../../review/models/DiffScope";
import type { ReviewMode } from "../../betterReview/models/ReviewMode";

/** What a Better Review run knows when it decides whether to run the checks. */
export interface ReviewChecksPhase {
  runId: number;
  /** The vault and catalogue name of the PR's repo, where its check commands are saved. */
  vault: string;
  repoName: string;
  repo: CatalogRepoRef;
  checkout: PullRequestCheckout;
  /** Every file the PR changes: a fix shows as gone, so a follow-up checks the whole PR, not only what changed since. */
  prFiles: DiffFile[];
  mode: ReviewMode;
  scope: DiffScope;
}
