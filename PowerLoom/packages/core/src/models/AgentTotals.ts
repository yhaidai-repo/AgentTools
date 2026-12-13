// What agents spent (per agent on the selected vault in a period, or on one PBI): finished runs with their tokens,
// cost and time. durationMs is the runs' own clock (a running run counts to now); workingMs is the time the provider
// reported for the finished runs.
export interface AgentTotals {
  runs: number;
  tokens: number;
  costUsd: number;
  accountingComplete?: boolean;
  durationMs: number;
  workingMs: number;
}
