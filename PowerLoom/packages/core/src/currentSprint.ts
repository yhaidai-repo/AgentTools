import type { PowerLoomDb } from "@powerloom/db";
import { z } from "zod";
import type { CurrentSprintDates } from "./models/CurrentSprintDates";
import { readValue, saveValue, vaultSettingKey } from "./settings";

const CURRENT_SPRINT_KEY = "currentSprint";
const CURRENT_SPRINT_DATES_KEY = "currentSprintDates";

const storedSprintDates = z.object({ path: z.string(), start: z.iso.date().nullable(), finish: z.iso.date().nullable() });

// Written by the vault's sync (which knows ADO's current iteration); PowerLoom's dispatch takes the current sprint first.
export async function saveCurrentSprint(db: PowerLoomDb, vault: string, iterationPath: string): Promise<void> {
  await saveValue(db, vaultSettingKey(vault, CURRENT_SPRINT_KEY), iterationPath);
}

export async function readCurrentSprint(db: PowerLoomDb, vault: string): Promise<string | null> {
  const value = await readValue<unknown>(db, vaultSettingKey(vault, CURRENT_SPRINT_KEY));

  return typeof value === "string" ? value : null;
}

// Written by the vault's sync next to the current sprint; null until a sync stored it.
export async function readCurrentSprintDates(db: PowerLoomDb, vault: string): Promise<CurrentSprintDates | null> {
  const value = await readValue<unknown>(db, vaultSettingKey(vault, CURRENT_SPRINT_DATES_KEY));
  const parsed = storedSprintDates.safeParse(value);

  return parsed.success ? parsed.data : null;
}
