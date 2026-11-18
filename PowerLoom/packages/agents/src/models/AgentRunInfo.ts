import type { ModelRef } from "@agenttools/runtime";
import type { UsageLabels } from "@agenttools/usage";
import type { SessionLink } from "../agentSessions/models/SessionLink";

// Known before any preparation, so the run is visible from its first step.
export interface AgentRunInfo {
  /** The agent id (agent_run.stage). */
  stage: string;
  pbiId: number | null;
  itemId?: string;
  labels: UsageLabels;
  model: ModelRef;
  promptVersion: string;
  /** Set for an agent session: a worker's short sub-run for the run that asked. It has no task, so no task conversation to continue. */
  agentSession?: SessionLink;
}
