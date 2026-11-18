// How an agent's sessions wait: the grace a worker gets past its time, and the longest one tool call waits for an answer.
export interface SessionsOptions {
  graceMs?: number;
  /** A waiting call returns the session id and "still running" after this long (below the provider's own tool timeout). */
  maxWaitMs?: number;
}
