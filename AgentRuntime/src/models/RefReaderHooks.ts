export interface RefReaderHooks {
  /** What to tell the agent when a run's commits of the branch aren't imported yet; null when nothing is pending. */
  pendingImport?: (repo: string, branch: string) => Promise<string | null>;
  /** The repo's default branch (its checkout, not a local change); unknown: the clone's HEAD branch is used. */
  defaultBranch?: (repo: string) => string | undefined;
  /** The commit of a branch only the run's PC checkout has, fetched from it; null when the run has no such checkout of the repo or it lacks the branch. */
  pcBranch?: (repo: string, branch: string) => Promise<string | null>;
}
