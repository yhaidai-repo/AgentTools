import type { SessionEndStatus } from "../../../models/SessionEndStatus";

// How a spawned thread's latest task ended, as its rollout tells it (task_complete, turn_aborted).
export interface CodexThreadEnd {
  status: SessionEndStatus;
  /** The thread's last message of that task; null when the rollout gave none. */
  summary: string | null;
  at: Date | null;
}
