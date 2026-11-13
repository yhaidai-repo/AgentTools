export interface BackgroundRequest {
  command: string;
  /** Under the workspace (or the run's worktree); the workspace itself when left out. */
  cwd?: string;
  /** Variables for this process only; the same names as a command's. */
  env?: Record<string, string>;
  /** How long to collect the first output before answering. */
  yieldMs: number;
  maxChars: number;
}
