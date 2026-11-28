import type { WorkScheduleItemChange } from "./WorkScheduleItemChange";
import type { WorkScheduleItemDates } from "./WorkScheduleItemDates";
import type { WorkScheduleSlot } from "./WorkScheduleSlot";

/** A computed schedule against the saved one, as PowerLoom answers it. saved: this request wrote it. */
export interface WorkScheduleForecast {
  slots: WorkScheduleSlot[];
  items: WorkScheduleItemDates[];
  diff: { addedSlots: WorkScheduleSlot[]; removedSlots: WorkScheduleSlot[]; changedItems: WorkScheduleItemChange[] };
  lanes: number;
  capacitySource: string;
  /** Google's busy times and moved events: used, off (Calendar off or not allowed) or failed. */
  google: string;
  saved: boolean;
}
