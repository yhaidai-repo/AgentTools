import type { SqlLocalFailure } from "./models/SqlLocalFailure";
import type { SqlLocalFailureStatus } from "./models/SqlLocalFailureStatus";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";

export function succeed<T>(value: T): SqlLocalOutcome<T> {
  return { ok: true, value };
}

export function refuse(status: SqlLocalFailureStatus, reason: string): SqlLocalFailure {
  return { ok: false, status, reason };
}
