import type { SqlLocalFailure } from "./models/SqlLocalFailure";
import type { SqlLocalFailureStatus } from "./models/SqlLocalFailureStatus";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";

export function succeed<T>(value: T): SqlLocalOutcome<T> {
  return { ok: true, value };
}

export function refuse(status: SqlLocalFailureStatus, reason: string): SqlLocalFailure {
  return { ok: false, status, reason };
}

/** A host port that is in use: refused like a conflict, but marked so a port chosen from the range can be replaced. */
export function refuseTakenPort(port: number): SqlLocalFailure {
  return { ...refuse(409, `The host port ${port} is in use: pass another port, or leave it out to get one from the configured range`), portTaken: true };
}
