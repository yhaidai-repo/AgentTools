import type { PowerLoomDb } from "@powerloom/db";
import { hostTimeZone } from "./hostTimeZone";
import type { WorkHours } from "./models/WorkHours";
import type { StoredWorkHours } from "./models/StoredWorkHours";
import type { WorkHoursView } from "./models/WorkHoursView";
import { readValue, vaultSettingKey } from "./settings";

export const WORK_HOURS_KEY = "workHours";
// PowerLoom's own WorkHoursSettings starts from the same values.
export const DEFAULT_WORK_HOURS: Readonly<WorkHours> = { timeZone: "UTC", days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" };

// What the vault chose (PowerLoom writes it: PUT /api/vaults/{vault}/work-hours), or the default hours in this PC's zone while it chose none.
export async function readWorkHours(db: PowerLoomDb, vault: string, host: string = hostTimeZone()): Promise<WorkHours> {
  return (await readWorkHoursView(db, vault, host)).hours;
}

/** The zone the vault's schedules (task schedules and flow Schedule triggers) are read in: its Work hours zone, this PC's while it chose none. */
export async function readScheduleZone(db: PowerLoomDb, vault: string, host: string = hostTimeZone()): Promise<string> {
  return (await readWorkHours(db, vault, host)).timeZone;
}

export async function readWorkHoursView(db: PowerLoomDb, vault: string, host: string = hostTimeZone()): Promise<WorkHoursView> {
  return workHoursViewOf(await readValue<StoredWorkHours>(db, vaultSettingKey(vault, WORK_HOURS_KEY)), host);
}

/** The stored hours the user chose win: saved with `chosen` (PowerLoom sets it on every save), they are kept as they are, UTC and the default
 *  values included. Hours stored without it (saved before the flag) are no choice while they are the default hours (UTC, Monday to Friday,
 *  09:00-17:00), as nothing stored is: the default hours in the zone of this PC. PowerLoom's WorkHoursDefaults has the same rule. */
export function workHoursViewOf(stored: StoredWorkHours | null, host: string): WorkHoursView {
  const { chosen, ...saved } = stored ?? {};
  const hours = { ...DEFAULT_WORK_HOURS, ...saved };

  return chosen !== true && isShippedWorkHours(hours) ? { hours: { ...hours, timeZone: host }, zoneFromThisPc: true } : { hours, zoneFromThisPc: false };
}

export function isShippedWorkHours(hours: WorkHours): boolean {
  const days = [...new Set(hours.days)].sort((a, b) => a - b);

  return hours.timeZone === DEFAULT_WORK_HOURS.timeZone && hours.start === DEFAULT_WORK_HOURS.start && hours.end === DEFAULT_WORK_HOURS.end && days.join() === DEFAULT_WORK_HOURS.days.join();
}
