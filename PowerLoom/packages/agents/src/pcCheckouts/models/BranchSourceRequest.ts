import type { RepoRef } from "@agenttools/runtime";

/** A branch to read for a review or a build: in the repo (held by the caller), with the PC checkout the task names, if any; `owner` names the lease taken on PowerLoom's own worktree while its edits are read. */
export interface BranchSourceRequest {
  repo: RepoRef;
  branch: string;
  pcCheckout: string | null;
  owner: string;
}
