import type { RunAgentSessionView } from "@powerloom/core";
import type { RunEventsLoader } from "./RunEventsLoader";
import type { RunHrefs } from "./RunHrefs";

export interface RunAgentSessionsProps {
  agentSessions: RunAgentSessionView[];
  hrefs: RunHrefs;
  /** The app's server action that loads a run's events; without it a session shows no trace. */
  loadRunEvents?: RunEventsLoader;
}
