// A local branch's pinned commit and the remote branch its changes are measured against.
export interface BranchHeadSource {
  sourceCommit: string;
  base: string;
}
