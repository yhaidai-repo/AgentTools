/** A commit of a branch as squashBranch reads it: its id, its parents and its subject line. */
export interface BranchCommit {
  sha: string;
  parents: string[];
  subject: string;
}
