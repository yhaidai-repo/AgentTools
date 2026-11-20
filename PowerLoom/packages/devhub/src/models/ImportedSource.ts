// DevHub's answer to an import: the worktree (on the host) it checked the commit out in.
export interface ImportedSource {
  repo: string;
  sha: string;
  path: string;
}
