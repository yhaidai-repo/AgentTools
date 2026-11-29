// Hard limits enforced by the runtime itself; budgets are enforced from outside through the abort signal.
export interface RunLimits {
  /** The main session's turns; sub-agents don't consume them (see `subAgentMaxTurns`). */
  maxTurns: number;
  /** The turns each sub-agent may take on its own; DEFAULT_SUB_AGENT_MAX_TURNS when left out. */
  subAgentMaxTurns?: number;
  timeoutMs: number;
  /** A cap on the main thread's tool calls that stops a run that only calls tools (Codex counts its turns in messages, not calls);
   *  DEFAULT_MAX_TOOL_CALLS when left out. A runtime that counts tool calls as turns ignores it. */
  maxToolCalls?: number;
}

export const DEFAULT_MAX_TOOL_CALLS = 1500;

// Well above what a sub-agent of a healthy run takes (the researchers of run 7157 made about 40 tool calls each): it ends
// one that loops, while the run's budget and timeout bound the cost of all of them together.
export const DEFAULT_SUB_AGENT_MAX_TURNS = 200;
