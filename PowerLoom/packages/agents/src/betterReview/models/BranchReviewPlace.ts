import type { CatalogRepoRef } from "../../repos/agentRepos";

// What a review with no pull request reviews: its PBI's work branch in the PBI's repo, against the base the work was built from.
export interface BranchReviewPlace {
  vault: string;
  pbiId: number;
  repo: CatalogRepoRef;
  branch: string;
  base: string;
}
