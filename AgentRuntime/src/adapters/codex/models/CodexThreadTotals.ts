import type { CodexTokenTotals } from "./CodexTokenTotals";

// One thread of a Codex run with its running token totals: the main thread (no session) or a sub-agent's.
export interface CodexThreadTotals {
  threadId: string;
  /** The sub-agent's session in the trace (CodexSubSessions); null for the main thread. */
  sessionId: string | null;
  /** The model its tokens are priced at. */
  model: string;
  totals: CodexTokenTotals;
}
