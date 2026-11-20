import type { EventBase } from "./EventBase";

// Tokens of one model turn; matches AgentUsage's UsageEvent shape structurally.
export interface TurnUsageEvent extends EventBase {
  type: "usage";
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  /** A result's correction: what the turns missed, sub-agents' usage among it. After it, the totals hold all usage so far. */
  correction?: boolean;
}
