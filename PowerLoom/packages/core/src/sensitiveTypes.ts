import { z } from "zod";
import type { SensitiveType } from "./models/SensitiveType";

// Apart from sensitiveData.ts (which reads the database) so the task input, which the browser bundle imports, stays free of it.
export const SENSITIVE_TYPES = ["server-names", "hostnames", "real-names", "secrets", "addresses", "phi"] as const;
// Always hidden: no vault setting, task input or agent can turn one off.
export const GLOBAL_SENSITIVE_TYPES: readonly SensitiveType[] = ["server-names", "hostnames", "real-names", "secrets", "addresses"];

/** A list of known types; a typo is refused so it cannot silently protect nothing. */
export const sensitiveTypesInput = z.array(z.enum(SENSITIVE_TYPES, `Unknown sensitive data type; use ${SENSITIVE_TYPES.join(", ")}.`));

/** The types to hide: the global ones, then the vault's, then the task's, each once. Nothing removes a type. */
export function effectiveSensitiveTypes(vaultTypes: readonly SensitiveType[], taskTypes: readonly SensitiveType[]): SensitiveType[] {
  return [...new Set([...GLOBAL_SENSITIVE_TYPES, ...vaultTypes, ...taskTypes])];
}

/** The types a vault adds: the list without the global ones (always on) or repeats. */
export function additionalSensitiveTypes(types: readonly SensitiveType[]): SensitiveType[] {
  return [...new Set(types)].filter((type) => !GLOBAL_SENSITIVE_TYPES.includes(type));
}
