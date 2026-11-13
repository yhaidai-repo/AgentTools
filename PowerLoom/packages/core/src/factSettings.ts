import type { PowerLoomDb } from "@powerloom/db";
import type { FactSettings } from "./models/FactSettings";
import { readValue, vaultSettingKey } from "./settings";

export const FACTS_KEY = "facts";

// What the vault saved (PowerLoom writes it: PUT /api/vaults/{vault}/fact-settings); null while it saved nothing, when PowerLoom's own
// default period applies (DEFAULT_RECHECK_DAYS).
export async function readFactSettings(db: PowerLoomDb, vault: string): Promise<FactSettings> {
  const stored = await readValue<Partial<{ recheckDays: number }>>(db, vaultSettingKey(vault, FACTS_KEY));

  return { recheckDays: stored?.recheckDays ?? null };
}
