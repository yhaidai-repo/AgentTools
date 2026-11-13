/** A path the model gave a file tool, as the sandbox has it (absolute, the worktree mounted at the runner's own path) and as the policies are asked about it
 *  (relative to the worktree, with nothing like `.planning/../src/x` left in it; a path outside the worktree stays absolute, so the folder guard sees it). */
export interface WorktreeTarget {
  absolute: string;
  forPolicy: string;
}
