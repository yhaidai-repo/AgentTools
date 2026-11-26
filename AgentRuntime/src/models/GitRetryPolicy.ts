/** How often a git command that reaches a remote is tried again after a transient network or TLS failure (KI-028). Unset fields take the defaults. */
export interface GitRetryPolicy {
  /** Tries in all, the first one included; 1 = no retry. Default 4. */
  attempts?: number;
  /** Wait before the first retry; each later retry waits twice as long as the one before. Default 10 s. */
  firstDelayMs?: number;
}
