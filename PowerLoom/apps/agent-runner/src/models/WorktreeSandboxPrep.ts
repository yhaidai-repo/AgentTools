// What the runner does to a run's worktree so that the run's sandbox can mount it (design docs/design/sandbox-shell.md §2.1).
export interface WorktreeSandboxPrep {
  /** Before the worktree is opened: removes what a run left that must not be mounted (a linked control folder, a replaced `.git` pointer). */
  repair(worktree: string): Promise<void>;
  /** After the worktree is prepared: its control folders exist as real folders, and the sandbox user owns the worktree. */
  prepare(worktree: string): Promise<void>;
}
