// What a task shows for a step that sets an agent's budgets in dollars; a proposed null keeps that budget as it is.
export interface AgentBudgetTargetView {
  setting: "agent.budget";
  stepIndex: number;
  agentId: string;
  agentLabel: string;
  current: { perRunUsd: number; dailyUsd: number };
  proposed: { perRunUsd: number | null; dailyUsd: number | null };
}
