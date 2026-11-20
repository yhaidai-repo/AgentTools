import type { EventBase } from "./EventBase";

// Running totals of a sub-session. Its tokens are a count only: costs come from the per-model usage events, which the SDK
// gives for sub-agents only at a result; a host may estimate a running sub-agent's spend from these meanwhile.
export interface SessionProgressEvent extends EventBase {
  type: "session_progress";
  sessionId: string;
  totalTokens: number;
  toolUses: number;
  durationMs: number;
  lastToolName: string | null;
  /** The sub-agent's model as its replies name it; null before its first reply, missing in older traces. */
  model?: string | null;
}
