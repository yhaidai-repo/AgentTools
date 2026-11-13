/** The branch refs of a cached repo as a run found them, kept until the run ends (or, after a crash, until the runner restarts). */
export interface RefSnapshot {
  repo: string;
  /** The repo's checkout in the cache, where git runs. */
  checkout: string;
  runId: string;
  /** The run's own branch: it is the run's to move. */
  ownBranch: string;
  /** Full ref name to object id: `refs/heads/*` and `refs/remotes/*`, symbolic refs left out. */
  refs: Record<string, string>;
}
