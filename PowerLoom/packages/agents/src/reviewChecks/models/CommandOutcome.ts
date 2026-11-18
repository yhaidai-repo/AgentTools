/** How one check command ended in the sandbox: what it printed that looks like a warning or error, and the end of its log for the report when it failed. */
export interface CommandOutcome {
  /** Null when the command was killed by the timeout or the sandbox could not run it. */
  exitCode: number | null;
  timedOut: boolean;
  /** The sandbox cut the command's output, so finding-shaped lines may be missing. */
  truncated: boolean;
  /** The lines that look like `path(line,col): warning ID: message` or `path:line:col: warning: message`, as printed. */
  diagnostics: string[];
  /** The last lines of the command's log. */
  tail: string;
}
