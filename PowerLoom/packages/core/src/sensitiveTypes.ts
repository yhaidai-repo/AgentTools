import { z } from "zod";
import type { SensitiveType } from "./models/SensitiveType";

// Apart from sensitiveData.ts (which reads the database) so the task input, which the browser bundle imports, stays free of it.
export const SENSITIVE_TYPES = ["server-names", "hostnames", "real-names", "secrets", "addresses", "phi"] as const;
// The PowerLoom-wide types, all hidden until the Operations setting `alwaysHiddenTypes` unticks some (Configuration → Agents → Sensitive data).
export const DEFAULT_GLOBAL_SENSITIVE_TYPES = ["server-names", "hostnames", "real-names", "secrets", "addresses"] as const;
// Hidden whatever the setting says: no setting, vault, task input or agent can turn it off.
export const LOCKED_SENSITIVE_TYPE: SensitiveType = "secrets";

/** A list of known types; a typo is refused so it cannot silently protect nothing. */
export const sensitiveTypesInput = z.array(z.enum(SENSITIVE_TYPES, `Unknown sensitive data type; use ${SENSITIVE_TYPES.join(", ")}.`));

/** The PowerLoom-wide choice: only the default types can be ticked. */
export const globalSensitiveTypesInput = z.array(z.enum(DEFAULT_GLOBAL_SENSITIVE_TYPES, `Unknown PowerLoom-wide sensitive data type; use ${DEFAULT_GLOBAL_SENSITIVE_TYPES.join(", ")}.`));

/** The PowerLoom-wide types that apply: the chosen ones (none chosen yet = every default) and always the locked one, once each. */
export function globalSensitiveTypes(chosen: readonly SensitiveType[] | null | undefined): SensitiveType[] {
  if (!chosen) {
    return [...DEFAULT_GLOBAL_SENSITIVE_TYPES];
  }

  return DEFAULT_GLOBAL_SENSITIVE_TYPES.filter((type) => type === LOCKED_SENSITIVE_TYPE || chosen.includes(type));
}

/** The types to hide: the PowerLoom-wide ones (secrets always), then the vault's, then the task's, each once. Nothing removes a type. */
export function effectiveSensitiveTypes(globalTypes: readonly SensitiveType[], vaultTypes: readonly SensitiveType[], taskTypes: readonly SensitiveType[]): SensitiveType[] {
  return [...new Set([...globalSensitiveTypes(globalTypes), ...vaultTypes, ...taskTypes])];
}

/** The types a vault adds: the list without the PowerLoom-wide ones (they have their own setting) or repeats. */
export function additionalSensitiveTypes(types: readonly SensitiveType[]): SensitiveType[] {
  return [...new Set(types)].filter((type) => !isDefaultGlobal(type));
}

function isDefaultGlobal(type: SensitiveType): boolean {
  return (DEFAULT_GLOBAL_SENSITIVE_TYPES as readonly SensitiveType[]).includes(type);
}
