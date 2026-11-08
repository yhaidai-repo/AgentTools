import type { PowerLoomDb } from "@powerloom/db";
import type { SensitiveSettings } from "./models/SensitiveSettings";
import type { SensitiveType } from "./models/SensitiveType";
import { readEffectiveOperations } from "./operationsSettings";
import { readValue, saveValue, vaultSettingKey } from "./settings";

export { DEFAULT_GLOBAL_SENSITIVE_TYPES, LOCKED_SENSITIVE_TYPE, SENSITIVE_TYPES, additionalSensitiveTypes, effectiveSensitiveTypes, globalSensitiveTypes, globalSensitiveTypesInput, sensitiveTypesInput } from "./sensitiveTypes";

export const SENSITIVE_KEY = "sensitive";
const DEFAULT_SENSITIVE_SETTINGS: SensitiveSettings = { additionalTypes: [] };

/** The PowerLoom-wide types hidden in every vault (Operations setting `alwaysHiddenTypes`; secrets always among them). */
export async function readGlobalSensitiveTypes(db: PowerLoomDb): Promise<SensitiveType[]> {
  return (await readEffectiveOperations(db)).alwaysHiddenTypes;
}

export async function readSensitiveSettings(db: PowerLoomDb, vault: string): Promise<SensitiveSettings> {
  const stored = await readValue<Partial<SensitiveSettings>>(db, vaultSettingKey(vault, SENSITIVE_KEY));

  return { ...DEFAULT_SENSITIVE_SETTINGS, ...stored };
}

export async function saveSensitiveSettings(db: PowerLoomDb, vault: string, settings: SensitiveSettings): Promise<void> {
  await saveValue(db, vaultSettingKey(vault, SENSITIVE_KEY), settings);
}
