/** What is left of the budgets the Coordinator's run works within, from the same reading as execution_budget. */
export interface ExecutionFlowBudget {
  run: { approximateTurns: number; maxTurns: number; spentUsd: number; budgetUsd: number; remainingUsd: number };
  /** The agent's and the shared daily budgets: scope, remaining USD (below zero once overrun) and limit. */
  daily: { scope: string; remainingUsd: number; limitUsd: number }[];
}
