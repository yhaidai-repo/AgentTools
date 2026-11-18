/** A check that is not run, or whose result cannot be told, and why. */
export interface SkippedCheck {
  skipped: string;
  /** The check takes `{files}` and none of the changed files is one it covers. */
  noFiles: boolean;
}
