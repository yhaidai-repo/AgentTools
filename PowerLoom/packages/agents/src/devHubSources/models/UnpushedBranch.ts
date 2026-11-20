import type { CatalogRepoRef } from "../../repos/agentRepos";

// A branch that exists only in PowerLoom's runner cache: its repo, the commit it is at and the remote branch its changes are measured against.
export interface UnpushedBranch {
  repo: CatalogRepoRef;
  branch: string;
  sha: string;
  base: string;
}
