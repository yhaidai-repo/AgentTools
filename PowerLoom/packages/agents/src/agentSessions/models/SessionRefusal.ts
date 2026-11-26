import type { SessionFailureKind } from "./SessionFailureKind";

// Why a message to a worker is not sent.
export interface SessionRefusal {
  kind: SessionFailureKind;
  reason: string;
}
