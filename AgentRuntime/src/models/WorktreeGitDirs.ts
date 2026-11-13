/** A cached repo's worktree as the cache knows it, not as the worktree's own `.git` file claims. */
export interface WorktreeGitDirs {
  /** The cached repo's git dir, which every worktree of the repo shares: `<cache>/<repo>/.git`. */
  commonDir: string;
  /** The worktree's own admin dir in it: `<commonDir>/worktrees/<name>` (HEAD, index). */
  adminDir: string;
}
