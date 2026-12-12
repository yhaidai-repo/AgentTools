/** A git command that failed: its message names the command and the start of what git said; `stderr` keeps all of it. */
export class GitCommandError extends Error {
  constructor(message: string, readonly stderr: string, readonly timedOut: boolean, readonly exitCode: number | null = null) {
    super(message);
    this.name = "GitCommandError";
  }
}

const EXIT_CODE_IN_MESSAGE = /exit code (\d+)\b/;

/** The exit code git ended with: the error's own, else the one its message names. Null for a timeout, a signal or an error that is not git's. */
export function exitCodeOf(error: unknown): number | null {
  if (error instanceof GitCommandError && error.exitCode !== null) {
    return error.exitCode;
  }

  const match = EXIT_CODE_IN_MESSAGE.exec(error instanceof Error ? error.message : String(error));

  return match ? Number(match[1]) : null;
}
