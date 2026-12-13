import type { CatalogRepoRef } from "../../repos/agentRepos";

// What a review with no pull request reviews: its PBI's work branch (or the branch of the PC checkout it names) in the task's or the PBI's repo, against the base the work was built from.
export interface BranchReviewPlace {
  vault: string;
  pbiId: number | null;
  repo: CatalogRepoRef;
  branch: string;
  base: string;
}
