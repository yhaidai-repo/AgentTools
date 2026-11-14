import { z } from "zod";
import type { Command } from "../models/Command";
import type { OperationsSettings } from "../models/OperationsSettings";
import type { OperationsView } from "../models/OperationsView";
import { globalSensitiveTypes, globalSensitiveTypesInput } from "../sensitiveTypes";
import { MAX_MCP_IDLE_MINUTES, MAX_PARALLEL_RUNS_LIMIT, MAX_PROVIDER_LIMIT_FALLBACK_MINUTES, MAX_RETENTION_DAYS, MAX_SQL_LOCAL_MEMORY_MB, MIN_SQL_LOCAL_MEMORY_MB, readOperationsSettings, saveOperationsSettings, operationsViewOf } from "../operationsSettings";

type OperationsInput = { [Field in keyof OperationsSettings]?: OperationsSettings[Field] };

const unset = "; null puts the .env default back, left out keeps the saved value";

// Configuration → Agents, Sync and Data: the operational settings that were once only
// env variables. They are one value for the whole PowerLoom and apply without a restart, except where a field says so.
export const saveOperationsSettingsCommand: Command<OperationsInput, OperationsView> = {
  name: "operations.saveSettings",
  description: "Set PowerLoom's global operational settings (one value for the whole PowerLoom, not per vault): maxParallelRuns (1 to 4 tasks the agent-runner runs at once; lowering it never stops a running task, new ones wait), toolCallRetentionDays and dataAccessRetentionDays (how long the logs of agents' tool calls and of their outside reads are kept), unattributedRunEventDays (how long the per-tool trace of a run no vault owns is kept; default 90), sqlLocalMemoryMb (memory limit of a Local SQL Server container, applied when a server is provisioned), mcpIdleMinutes (minutes without a call before a chat session is closed), providerLimitFallbackMinutes (how long a provider's agents wait after a usage limit that names no reset time, 1 to 10080; the run's subscription windows are read first) and alwaysHiddenTypes (the sensitive data types hidden in every vault's screenshots and GIFs: any of server-names, hostnames, real-names, secrets, addresses; all five by default; secrets is always hidden and cannot be turned off; a vault adds its own on top, see sensitive_saveSettings). Only the fields given change. A value never saved falls back to the .env default. settings_get shows the saved and the effective values. Show the user the current values (settings_get) and the new ones before calling.",
  input: z.object({
    maxParallelRuns: z.number().int().min(1).max(MAX_PARALLEL_RUNS_LIMIT).nullable().optional().describe(`Tasks the agent-runner runs at once${unset}`),
    toolCallRetentionDays: z.number().int().min(1).max(MAX_RETENTION_DAYS).nullable().optional().describe(`Days the tool call log is kept${unset}`),
    dataAccessRetentionDays: z.number().int().min(1).max(MAX_RETENTION_DAYS).nullable().optional().describe(`Days the log of outside reads is kept${unset}`),
    unattributedRunEventDays: z.number().int().min(1).max(MAX_RETENTION_DAYS).nullable().optional().describe(`Days the per-tool trace of a run no vault owns is kept${unset}`),
    sqlLocalMemoryMb: z.number().int().min(MIN_SQL_LOCAL_MEMORY_MB).max(MAX_SQL_LOCAL_MEMORY_MB).nullable().optional().describe(`Memory limit of a Local SQL Server container, MB${unset}`),
    mcpIdleMinutes: z.number().int().min(1).max(MAX_MCP_IDLE_MINUTES).nullable().optional().describe(`Idle minutes before a chat session is closed${unset}`),
    providerLimitFallbackMinutes: z.number().int().min(1).max(MAX_PROVIDER_LIMIT_FALLBACK_MINUTES).nullable().optional().describe(`Minutes a provider's agents wait after a usage limit with no reset time${unset}`),
    alwaysHiddenTypes: globalSensitiveTypesInput.nullable().optional().describe(`Every PowerLoom-wide type to hide, replacing the saved list (secrets is added if left out); null puts all five back, left out keeps the saved list`),
  }),
  async run(context, input) {
    const saved = { ...(await readOperationsSettings(context.db)), ...withoutUndefined(input) };
    const settings = { ...saved, alwaysHiddenTypes: lockedTypesOf(saved.alwaysHiddenTypes) };

    await saveOperationsSettings(context.db, settings);

    return { ok: true, value: operationsViewOf(settings) };
  },
};

// A saved list always holds the locked type; null stays "every default type".
function lockedTypesOf(types: OperationsSettings["alwaysHiddenTypes"]): OperationsSettings["alwaysHiddenTypes"] {
  return types ? globalSensitiveTypes(types) : null;
}

function withoutUndefined(input: OperationsInput): OperationsInput {
  return Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
}
