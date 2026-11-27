// What the agents estimated, split (user request 2026-10-18): the time a developer needs without an agent, and the
// time with an agent doing the work. Hours; null when no agent estimated it.
export interface AgentEstimate {
  /** A developer without an agent, from each PBI's latest estimate. */
  humanHours: number | null;
  /** An agent doing the work, from the same estimates; some old ones have none. */
  agentHours: number | null;
}
