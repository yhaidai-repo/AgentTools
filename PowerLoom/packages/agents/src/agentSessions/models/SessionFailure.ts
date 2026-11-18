import type { SessionFailureKind } from "./SessionFailureKind";

export interface SessionFailure {
  kind: SessionFailureKind;
  reason: string;
  /** The session it belongs to, when one was started (a failed message may be followed by another). */
  sessionId: string | null;
  runId: number | null;
  costUsd: number;
}
