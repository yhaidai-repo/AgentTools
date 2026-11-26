import type { AgentDefinition } from "@agenttools/config";
import type { SessionLimits } from "./SessionLimits";
import type { AgentSession } from "./AgentSession";

export interface WorkerRunRequest {
  worker: AgentDefinition;
  message: string;
  parentRunId: number;
  /** The agent session this message follows up; null for a new agent session. */
  continues: AgentSession | null;
  limits: SessionLimits;
  /** Aborted by the caller's Stop or when the agent session's time is up. */
  signal: AbortSignal;
  /** The user's Cancel of this worker alone: it stops the session and leaves the caller running. */
  cancel(): void;
}
