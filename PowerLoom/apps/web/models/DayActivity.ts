// One budget day (00:00 UTC) of the agents' work: the runs started that day and the finished runs' cost, tokens and run
// time per agent.
export interface DayActivity {
  /** YYYY-MM-DD, UTC. */
  day: string;
  runs: number;
  failures: number;
  /** Runs stopped by their budget: not failures (user decision 2026-10-13). */
  budgetStops: number;
  /** Runs the user stopped in PowerLoom: not failures either (user decision 2026-10-29). */
  userStops: number;
  costByAgent: Record<string, number>;
  /** What the daily budget counts per agent (budgetCost: a run without a provider total at its token cost or reservation), for the budget meters. */
  budgetCostByAgent: Record<string, number>;
  /** Runs counted at an estimate per agent. */
  estimatedRunsByAgent: Record<string, number>;
  accountingComplete?: boolean;
  tokensByAgent: Record<string, number>;
  durationMsByAgent: Record<string, number>;
}
