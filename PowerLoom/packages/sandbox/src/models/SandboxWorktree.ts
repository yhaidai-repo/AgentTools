/** The run's git worktree as the runner sees it. The sandbox mounts these paths at the same places (volume subpaths of the repo cache). */
export interface SandboxWorktree {
  /** The worktree's folder: `<root>/.worktrees/<cache>/<repo>/<branch>`. */
  path: string;
  /** The run's own git dir, made by the runner for this run: `<root>/.runs/<cache>/<repo>/<runId>`. The sandbox writes it (its `config` and `hooks` are read-only mounts); nothing else of the shared clone is writable. */
  runRepo: string;
  /** The shared clone's object store, `<root>/<cache>/<repo>/.git/objects`: mounted read-only, because the run repo's alternates file names it. */
  objectsDir: string;
  /** Mount everything read-only: a throwaway sandbox that only reads the run repo to make its bundle (after a crash). */
  readOnly?: boolean;
}
