import type { EventBase } from "./EventBase";

// A sub-agent took another turn. The run's own turn limit never counts it: each sub-agent has a cap of its own.
export interface SubAgentTurnEvent extends EventBase {
  type: "sub_agent_turn";
  /** The sub-agent's sub-session id (Claude) or thread id (Codex). */
  subAgentId: string;
  /** The turns this sub-agent has taken so far; above `maxTurns` its tool calls are refused. */
  turns: number;
  maxTurns: number;
}
