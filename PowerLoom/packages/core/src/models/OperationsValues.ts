import type { SensitiveType } from "./SensitiveType";

// The operational settings as they apply: the saved value, else the env default, else the built-in one.
export interface OperationsValues {
  maxParallelRuns: number;
  toolCallRetentionDays: number;
  dataAccessRetentionDays: number;
  unattributedRunEventDays: number;
  sqlLocalMemoryMb: number;
  mcpIdleMinutes: number;
  providerLimitFallbackMinutes: number;
  /** Hidden in every vault: the chosen types, secrets always included. */
  alwaysHiddenTypes: SensitiveType[];
}
