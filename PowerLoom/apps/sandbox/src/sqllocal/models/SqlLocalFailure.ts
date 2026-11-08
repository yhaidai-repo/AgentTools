import type { SqlLocalFailureStatus } from "./SqlLocalFailureStatus";

export interface SqlLocalFailure {
  ok: false;
  status: SqlLocalFailureStatus;
  reason: string;
}
