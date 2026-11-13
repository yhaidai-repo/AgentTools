/** A path in a worktree: the worktree, the path below it, and its parts. */
export interface WorktreePlace {
  root: string;
  target: string;
  parts: string[];
}
