import type { SessionAnswer } from "./SessionAnswer";
import type { SessionState } from "./SessionState";

// What agent_status tells: the session's state and its latest answer (or why the last message failed).
export interface SessionStatus {
  sessionId: string;
  worker: string;
  state: SessionState;
  runId: number | null;
  latest: SessionAnswer | null;
}
