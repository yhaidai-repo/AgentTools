// Hard limits enforced by the runtime itself; budgets are enforced from outside through the abort signal.
export interface RunLimits {
  maxTurns: number;
  timeoutMs: number;
  /** A cap on the tool calls of a run that stops one that only calls tools (Codex counts its turns in messages, not calls);
   *  DEFAULT_MAX_TOOL_CALLS when left out. A runtime that counts tool calls as turns ignores it. */
  maxToolCalls?: number;
}

export const DEFAULT_MAX_TOOL_CALLS = 1500;
