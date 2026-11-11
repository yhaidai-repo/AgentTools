import type { SqlLocalFailureStatus } from "./SqlLocalFailureStatus";

export interface SqlLocalFailure {
  ok: false;
  status: SqlLocalFailureStatus;
  reason: string;
  /** Set when the failure is a host port that is in use, so a port chosen from the range can be replaced by the next one. */
  portTaken?: true;
}
