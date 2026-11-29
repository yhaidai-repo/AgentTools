// What a run has used of its limits so far, as its tool results tell the agent.
export interface RunUse {
  /** The main agent's turns; its sub-agents' are apart. */
  turns: number;
  maxTurns: number;
  /** All sub-agents' turns together. */
  subAgentTurns: number;
  /** The cap of each sub-agent on its own. */
  subAgentMaxTurns: number;
  spentUsd: number;
  /** 0: no per-run budget. */
  budgetUsd: number;
}
