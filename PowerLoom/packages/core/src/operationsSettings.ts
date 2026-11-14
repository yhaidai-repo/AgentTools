import type { PowerLoomDb } from "@powerloom/db";
import type { OperationsSettings } from "./models/OperationsSettings";
import type { OperationsValues } from "./models/OperationsValues";
import type { OperationsView } from "./models/OperationsView";
import { readValue, saveValue } from "./settings";
import { globalSensitiveTypes } from "./sensitiveTypes";

// One for the whole PowerLoom (PowerLoom's `config` table, key `operations`): the commands save it; the services read it
// when they need the value, so a change counts without a restart.
export const OPERATIONS_KEY = "operations";

/** Parallel runs: 1 is one task at a time, as before; the cap keeps the runner's CPU, memory and daily budgets sane. */
export const MAX_PARALLEL_RUNS_LIMIT = 4;
export const MAX_RETENTION_DAYS = 3650;
export const MIN_SQL_LOCAL_MEMORY_MB = 2048;
export const MAX_SQL_LOCAL_MEMORY_MB = 131072;
export const MAX_MCP_IDLE_MINUTES = 1440;
export const MAX_PROVIDER_LIMIT_FALLBACK_MINUTES = 10080;

export const NO_OPERATIONS_SAVED: OperationsSettings = {
  maxParallelRuns: null,
  toolCallRetentionDays: null,
  dataAccessRetentionDays: null,
  unattributedRunEventDays: null,
  sqlLocalMemoryMb: null,
  mcpIdleMinutes: null,
  providerLimitFallbackMinutes: null,
  alwaysHiddenTypes: null,
};

// The defaults from before these were settings (the env variables' own defaults).
const BUILT_IN = { maxParallelRuns: 1, toolCallRetentionDays: 90, dataAccessRetentionDays: 365, unattributedRunEventDays: 90, sqlLocalMemoryMb: 4096, mcpIdleMinutes: 30, providerLimitFallbackMinutes: 60 };

export async function readOperationsSettings(db: PowerLoomDb): Promise<OperationsSettings> {
  const stored = await readValue<Partial<OperationsSettings>>(db, OPERATIONS_KEY);

  return { ...NO_OPERATIONS_SAVED, ...stored };
}

export async function saveOperationsSettings(db: PowerLoomDb, settings: OperationsSettings): Promise<void> {
  await saveValue(db, OPERATIONS_KEY, settings);
}

/** The value that applies: a saved one, else the service's env variable, else the built-in default. */
export function effectiveOperations(saved: OperationsSettings, env: Readonly<Record<string, string | undefined>> = process.env): OperationsValues {
  return {
    maxParallelRuns: saved.maxParallelRuns ?? wholeNumber(env.RUNNER_MAX_PARALLEL_RUNS, BUILT_IN.maxParallelRuns),
    toolCallRetentionDays: saved.toolCallRetentionDays ?? wholeNumber(env.TOOL_CALL_RETENTION_DAYS, BUILT_IN.toolCallRetentionDays),
    dataAccessRetentionDays: saved.dataAccessRetentionDays ?? wholeNumber(env.DATA_ACCESS_RETENTION_DAYS, BUILT_IN.dataAccessRetentionDays),
    unattributedRunEventDays: saved.unattributedRunEventDays ?? BUILT_IN.unattributedRunEventDays,
    sqlLocalMemoryMb: saved.sqlLocalMemoryMb ?? wholeNumber(env.SQL_LOCAL_MEMORY_MB, BUILT_IN.sqlLocalMemoryMb),
    mcpIdleMinutes: saved.mcpIdleMinutes ?? wholeNumber(env.MCP_IDLE_MINUTES, BUILT_IN.mcpIdleMinutes),
    providerLimitFallbackMinutes: saved.providerLimitFallbackMinutes ?? wholeNumber(env.PROVIDER_LIMIT_FALLBACK_MINUTES, BUILT_IN.providerLimitFallbackMinutes),
    alwaysHiddenTypes: globalSensitiveTypes(saved.alwaysHiddenTypes),
  };
}

export async function readEffectiveOperations(db: PowerLoomDb, env: Readonly<Record<string, string | undefined>> = process.env): Promise<OperationsValues> {
  return effectiveOperations(await readOperationsSettings(db), env);
}

export async function readOperationsView(db: PowerLoomDb, env: Readonly<Record<string, string | undefined>> = process.env): Promise<OperationsView> {
  return operationsViewOf(await readOperationsSettings(db), env);
}

export function operationsViewOf(saved: OperationsSettings, env: Readonly<Record<string, string | undefined>> = process.env): OperationsView {
  return { saved, effective: effectiveOperations(saved, env), defaults: effectiveOperations(NO_OPERATIONS_SAVED, env) };
}

// An env value that is not a whole number of at least 1 is the built-in default. The limits above bind only what is saved:
// a value .env set before keeps applying while nothing is saved.
function wholeNumber(value: string | undefined, fallback: number): number {
  const number = Number(value?.trim() || fallback);

  return Number.isInteger(number) && number >= 1 ? number : fallback;
}
