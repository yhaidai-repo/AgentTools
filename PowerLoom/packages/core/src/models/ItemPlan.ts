import type { PlannedDates } from "./PlannedDates";

// One PBI's or task's planned dates, with the time zone to show them in.
export interface ItemPlan {
  timeZone: string;
  dates: PlannedDates;
}
