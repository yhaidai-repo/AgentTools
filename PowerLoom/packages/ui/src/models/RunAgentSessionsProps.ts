import type { RunAgentSessionView } from "@powerloom/core";
import type { AgentColorSource } from "./AgentColorSource";
import type { RunEventsLoader } from "./RunEventsLoader";
import type { RunHrefs } from "./RunHrefs";

export interface RunAgentSessionsProps {
  agentSessions: RunAgentSessionView[];
  hrefs: RunHrefs;
  /** True while the run that asked still runs: the panel then says "live". */
  isLive?: boolean;
  /** The app's server action that loads a run's events; without it a session shows no trace. */
  loadRunEvents?: RunEventsLoader;
  /** What the page already says about how its run ended: a session that failed with the same words does not repeat it. */
  sharedError?: string | null;
  /** The agents with their labels: a session's worker is named by its label, not its id. */
  agents?: readonly AgentColorSource[];
}
