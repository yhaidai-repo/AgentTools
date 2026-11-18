import type { AgentSessions } from "../AgentSessions";
import type { SessionWorkerInfo } from "./SessionWorkerInfo";

// What a run that may start agent sessions holds: their state and the agents it may start, for the tool descriptions.
export interface SessionAccess {
  calls: AgentSessions;
  workers: SessionWorkerInfo[];
}
