// What one agent session is held to: the caller's calls, and the worker's own budget, turns and time for the sub-run.
export interface SessionLimits {
  maxSessions: number;
  budgetUsd: number;
  maxTurns: number;
  timeoutMs: number;
}
