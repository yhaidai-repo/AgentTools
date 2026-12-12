// A step that sets an agent's budgets in dollars; null leaves that budget as it is.
export interface AgentBudgetTarget {
  setting: "agent.budget";
  agentId: string;
  perRunUsd: number | null;
  dailyUsd: number | null;
}
