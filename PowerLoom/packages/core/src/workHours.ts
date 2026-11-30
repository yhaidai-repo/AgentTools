import type { PowerLoomDb } from "@powerloom/db";
import { hostTimeZone } from "./hostTimeZone";
import type { WorkHours } from "./models/WorkHours";
import type { WorkHoursView } from "./models/WorkHoursView";
import { readValue, vaultSettingKey } from "./settings";

export const WORK_HOURS_KEY = "workHours";
// PowerLoom's own WorkHoursSettings starts from the same values.
export const DEFAULT_WORK_HOURS: Readonly<WorkHours> = { timeZone: "UTC", days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" };

// What the vault chose (PowerLoom writes it: PUT /api/vaults/{vault}/work-hours), or the default hours in this PC's zone while it chose none.
export async function readWorkHours(db: PowerLoomDb, vault: string, host: string = hostTimeZone()): Promise<WorkHours> {
  return (await readWorkHoursView(db, vault, host)).hours;
}

export async function readWorkHoursView(db: PowerLoomDb, vault: string, host: string = hostTimeZone()): Promise<WorkHoursView> {
  return workHoursViewOf(await readValue<Partial<WorkHours>>(db, vaultSettingKey(vault, WORK_HOURS_KEY)), host);
}

/** The stored hours the user chose win. Nothing stored, or the default hours stored as they are (UTC, Monday to Friday, 09:00-17:00, which an
 *  install saved before the PC's zone counted), is no choice: the default hours in the zone of this PC. PowerLoom's WorkHoursDefaults has
 *  the same rule. */
export function workHoursViewOf(stored: Partial<WorkHours> | null, host: string): WorkHoursView {
  const hours = { ...DEFAULT_WORK_HOURS, ...stored };

  return isShippedWorkHours(hours) ? { hours: { ...hours, timeZone: host }, zoneFromThisPc: true } : { hours, zoneFromThisPc: false };
}

export function isShippedWorkHours(hours: WorkHours): boolean {
  const days = [...new Set(hours.days)].sort((a, b) => a - b);

  return hours.timeZone === DEFAULT_WORK_HOURS.timeZone && hours.start === DEFAULT_WORK_HOURS.start && hours.end === DEFAULT_WORK_HOURS.end && days.join() === DEFAULT_WORK_HOURS.days.join();
}
