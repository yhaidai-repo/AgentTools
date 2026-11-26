import type { SessionAnswer } from "./SessionAnswer";
import type { SessionState } from "./SessionState";

// One live session of another agent, kept for as long as the caller's run: the worker, its state, the run whose
// conversation the next message continues, the latest answer, and the message in progress.
export interface AgentSession {
  sessionId: string;
  worker: string;
  state: SessionState;
  lastRunId: number | null;
  conversationId: string | null;
  /** The latest answer or, when there is none, why the last message failed. */
  latest: SessionAnswer | null;
  /** The message in progress: it settles with its answer, never rejects. */
  turn: Promise<SessionAnswer> | null;
  /** The worker's run really ending (slot freed, cost counted): later than the answer after a timeout or a stop. */
  settled: Promise<void> | null;
  /** Stops the message in progress. */
  abort: AbortController | null;
  /** The user cancelled the worker's run: the session is stopped, and its answer says who stopped it. */
  isCancelled?: boolean;
}
