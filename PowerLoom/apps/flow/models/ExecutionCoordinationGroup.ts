import type { RunAgentSessionView } from "@powerloom/core";
import type { RunView } from "@/lib/views";

// One run of an execution that asked other agents, with the agent sessions it held: a card of the execution page's Coordination.
export interface ExecutionCoordinationGroup {
  caller: RunView;
  agentSessions: RunAgentSessionView[];
}
