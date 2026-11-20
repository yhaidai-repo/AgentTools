import type { ItemStatus } from "@powerloom/core";

// What an end did: `applied` is false when the task was no longer in progress (a repeated call); `status` is its status after.
export interface TaskEndResult {
  applied: boolean;
  status: ItemStatus;
  releasedDependents: string[];
}
