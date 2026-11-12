/** Where the runner's git finds a cached repo or one of its worktrees, from the runner's own knowledge. */
export interface RepoGitDirs {
  /** The cached repo's own git dir, `<cache>/<repo>/.git`, which every worktree shares. */
  commonDir: string;
  /** Variables that make git use these dirs and ignore the worktree's `.git` file (which a run can rewrite); none for the cache's own checkout. */
  env: Record<string, string>;
}
