// A run's turn limits and what its sub-agents took, as its trace tells them. The main agent's turns are on the run's
// usage record once it ends.
export interface RunTurnLimits {
  /** The main agent's turn limit; null when the trace never told. */
  maxTurns: number | null;
  /** Each sub-agent's own cap; null when the trace never told. */
  subAgentMaxTurns: number | null;
  /** All sub-agents' turns together. */
  subAgentTurns: number;
  subAgents: number;
}
