// The task that gets the build's branch and pull request description, and whether the worktree is held until it closes.
export interface HandOverNote {
  taskId: string;
  isHeld: boolean;
}
