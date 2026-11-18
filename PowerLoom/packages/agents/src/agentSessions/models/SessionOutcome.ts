import type { SessionAnswer } from "./SessionAnswer";
import type { SessionStarted } from "./SessionStarted";
import type { SessionStatus } from "./SessionStatus";

// What a call on a session gives the caller: the answer it waited for, a started session it didn't wait for, or a status.
export type SessionOutcome =
  | SessionAnswer
  | { ok: true; started: SessionStarted }
  | { ok: true; status: SessionStatus };
