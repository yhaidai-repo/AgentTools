import type { CoordinationRecord } from "./CoordinationRecord";

// A task's coordination record with the task it is kept with.
export interface TaskCoordinationRecord {
  taskId: string;
  taskTitle: string;
  record: CoordinationRecord;
}
