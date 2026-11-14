/** A run's own git dir, kept by the runner (not in the run repo, which the sandbox writes): what it needs to import the run's branch and to remove the run repo. */
export interface RunRepoRecord {
  repo: string;
  runId: string;
  branch: string;
  /** The branch's tip in the shared clone when the run started: the import must descend from it and moves the branch from it. */
  base: string;
  worktree: string;
  runRepo: string;
  objectsDir: string;
  /** The shared clone's checkout, where git runs. */
  checkout: string;
  /** The shared clone's admin dir of the worktree: the worktree's `.git` file names it again when the run's git dir is removed. */
  sharedAdmin?: string;
  /** How many times taking the run's branch after a crash has failed. */
  attempts?: number;
  /** Why the runner refused the run's bundle: set once, it is not tried again (the same bundle gives the same answer) and its git dir is kept for a person. */
  refusal?: string;
  /** The run's branch was taken into the shared clone (or the run made no commit): the run's git dir may go. */
  isImported?: boolean;
}
