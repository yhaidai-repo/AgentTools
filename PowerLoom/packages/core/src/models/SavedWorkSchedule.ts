import type { WorkScheduleItemDates } from "./WorkScheduleItemDates";
import type { WorkScheduleSlot } from "./WorkScheduleSlot";

/** savedAt is null while nothing is saved. */
export interface SavedWorkSchedule {
  savedAt: string | null;
  slots: WorkScheduleSlot[];
  items: WorkScheduleItemDates[];
}
