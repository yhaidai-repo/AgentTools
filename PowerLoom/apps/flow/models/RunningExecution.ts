import type { ExecutionBadge } from "./ExecutionBadge";

// A pipeline's execution that runs now, as its header's chip shows it.
export interface RunningExecution {
  id: string;
  badge: ExecutionBadge;
}
