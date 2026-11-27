import type { PowerLoomDb } from "@powerloom/db";
import type { WorkHours } from "./models/WorkHours";
import { readValue, vaultSettingKey } from "./settings";

export const WORK_HOURS_KEY = "workHours";
// PowerLoom's own WorkHoursSettings starts from the same values.
export const DEFAULT_WORK_HOURS: Readonly<WorkHours> = { timeZone: "UTC", days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" };

// What the vault saved (PowerLoom writes it: PUT /api/vaults/{vault}/work-hours), or the default while it saved nothing.
export async function readWorkHours(db: PowerLoomDb, vault: string): Promise<WorkHours> {
  const stored = await readValue<Partial<WorkHours>>(db, vaultSettingKey(vault, WORK_HOURS_KEY));

  return { ...DEFAULT_WORK_HOURS, ...stored };
}
