/** What a review's checks may spend (the agent's Config options, stage 3): each command's time, all commands' time, the findings reported and the files passed as `{files}`. */
export interface CheckLimits {
  commandTimeoutMs: number;
  totalMs: number;
  maxFindings: number;
  maxFiles: number;
}
