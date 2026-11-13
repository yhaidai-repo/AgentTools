/** A worktree whose admin dir git removed (pruned, or lost in a crash): nothing an agent did, and nothing to protect; the runner
 *  makes it again. */
export class StaleWorktreeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StaleWorktreeError";
  }
}
