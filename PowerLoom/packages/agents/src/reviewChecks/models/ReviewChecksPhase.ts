import type { PullRequestCheckout } from "@agenttools/runtime";
import type { DiffFile } from "../../review/models/DiffFile";
import type { CatalogRepoRef } from "../../repos/agentRepos";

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
  /** The head differs from the commit the last review saw. A run for other reviewers' comments with no push has nothing new to check. */
  codeChanged: boolean;
}
