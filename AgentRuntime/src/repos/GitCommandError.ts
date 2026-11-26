/** A git command that failed: its message names the command and the start of what git said; `stderr` keeps all of it. */
export class GitCommandError extends Error {
  constructor(message: string, readonly stderr: string, readonly timedOut: boolean) {
    super(message);
    this.name = "GitCommandError";
  }
}
