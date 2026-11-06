import type { PowerLoomDb } from "@powerloom/db";
import type { SensitiveSettings } from "./models/SensitiveSettings";
import { readValue, saveValue, vaultSettingKey } from "./settings";

export { GLOBAL_SENSITIVE_TYPES, SENSITIVE_TYPES, additionalSensitiveTypes, effectiveSensitiveTypes, sensitiveTypesInput } from "./sensitiveTypes";

export const SENSITIVE_KEY = "sensitive";
const DEFAULT_SENSITIVE_SETTINGS: SensitiveSettings = { additionalTypes: [] };

export async function readSensitiveSettings(db: PowerLoomDb, vault: string): Promise<SensitiveSettings> {
  const stored = await readValue<Partial<SensitiveSettings>>(db, vaultSettingKey(vault, SENSITIVE_KEY));

  return { ...DEFAULT_SENSITIVE_SETTINGS, ...stored };
}

export async function saveSensitiveSettings(db: PowerLoomDb, vault: string, settings: SensitiveSettings): Promise<void> {
  await saveValue(db, vaultSettingKey(vault, SENSITIVE_KEY), settings);
}
