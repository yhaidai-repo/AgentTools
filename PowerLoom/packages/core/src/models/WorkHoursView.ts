import type { WorkHours } from "./WorkHours";

/** A vault's work hours as they are in effect, and whether their time zone is this PC's because the vault chose none. */
export interface WorkHoursView {
  hours: WorkHours;
  zoneFromThisPc: boolean;
}
