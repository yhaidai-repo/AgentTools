import type { WorkScheduleSlotKind } from "./WorkScheduleSlotKind";

// A slot the forecast keeps where it is, in place of the saved locks of the same item, stage and kind.
export interface WorkScheduleLock {
  pbiId: number | null;
  taskId: string | null;
  stage: string;
  kind: WorkScheduleSlotKind;
  startsAt: string;
  endsAt: string;
}
