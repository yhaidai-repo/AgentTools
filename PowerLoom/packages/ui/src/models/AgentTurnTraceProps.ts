import type { RunEventsLoader } from "./RunEventsLoader";

export interface AgentTurnTraceProps {
  runId: number;
  loadRunEvents: RunEventsLoader;
}
