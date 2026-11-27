import type { WorkScheduleItemDates } from "./WorkScheduleItemDates";

// An item whose dates differ from the saved ones; null on the side that does not plan it.
export interface WorkScheduleItemChange {
  pbiId: number | null;
  taskId: string | null;
  saved: WorkScheduleItemDates | null;
  forecast: WorkScheduleItemDates | null;
}
