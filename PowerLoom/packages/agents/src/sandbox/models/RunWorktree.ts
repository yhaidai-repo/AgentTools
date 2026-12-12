// The run's git worktree, when it edits and commits code there (an implementation run): the repo it belongs to and its
// folder on the runner. The sandbox copies that repo from the worktree instead of the cache, so it sees the commits.
export interface RunWorktree {
  /** The repo's name, as the repo tools name it. */
  repo: string;
  /** The worktree's folder on the runner. */
  path: string;
  /** The run's own git dir and the shared clone's object store (read-only), which the sandbox mounts at the same paths; a worktree without them is not mounted. */
  runRepo?: string;
  objectsDir?: string;
  /** The branch's tip the run started from; what a nested agent folder must still match to count as the repo's own content. */
  startCommit?: string;
  /** Mount them all read-only: a throwaway sandbox that only makes the bundle of a run that was cut off. */
  readOnly?: boolean;
}
