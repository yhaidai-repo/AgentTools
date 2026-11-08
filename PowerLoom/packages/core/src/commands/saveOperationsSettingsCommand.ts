import { z } from "zod";
import type { Command } from "../models/Command";
import type { OperationsSettings } from "../models/OperationsSettings";
import type { OperationsView } from "../models/OperationsView";
import { MAX_MCP_IDLE_MINUTES, MAX_PARALLEL_RUNS_LIMIT, MAX_RETENTION_DAYS, MAX_SQL_LOCAL_MEMORY_MB, MIN_SQL_LOCAL_MEMORY_MB, readOperationsSettings, saveOperationsSettings, operationsViewOf } from "../operationsSettings";

type OperationsInput = { [Field in keyof OperationsSettings]?: OperationsSettings[Field] };

const unset = "; null puts the .env default back, left out keeps the saved value";

// Settings → Agents, Sync and Data access (Configuration app): the operational settings that were once only
// env variables. They are one value for the whole PowerLoom and apply without a restart, except where a field says so.
export const saveOperationsSettingsCommand: Command<OperationsInput, OperationsView> = {
  name: "operations.saveSettings",
  description: "Set PowerLoom's global operational settings (one value for the whole PowerLoom, not per vault): maxParallelRuns (1 to 4 tasks the agent-runner runs at once; lowering it never stops a running task, new ones wait), toolCallRetentionDays and dataAccessRetentionDays (how long the logs of agents' tool calls and of their outside reads are kept), sqlLocalMemoryMb (memory limit of a Local SQL Server container, applied when a server is provisioned) and mcpIdleMinutes (minutes without a call before a chat session is closed). Only the fields given change. A value never saved falls back to the .env default. settings_get shows the saved and the effective values. Show the user the current values (settings_get) and the new ones before calling.",
  input: z.object({
    maxParallelRuns: z.number().int().min(1).max(MAX_PARALLEL_RUNS_LIMIT).nullable().optional().describe(`Tasks the agent-runner runs at once${unset}`),
    toolCallRetentionDays: z.number().int().min(1).max(MAX_RETENTION_DAYS).nullable().optional().describe(`Days the tool call log is kept${unset}`),
    dataAccessRetentionDays: z.number().int().min(1).max(MAX_RETENTION_DAYS).nullable().optional().describe(`Days the log of outside reads is kept${unset}`),
    sqlLocalMemoryMb: z.number().int().min(MIN_SQL_LOCAL_MEMORY_MB).max(MAX_SQL_LOCAL_MEMORY_MB).nullable().optional().describe(`Memory limit of a Local SQL Server container, MB${unset}`),
    mcpIdleMinutes: z.number().int().min(1).max(MAX_MCP_IDLE_MINUTES).nullable().optional().describe(`Idle minutes before a chat session is closed${unset}`),
  }),
  async run(context, input) {
    const saved = { ...(await readOperationsSettings(context.db)), ...withoutUndefined(input) };
    await saveOperationsSettings(context.db, saved);

    return { ok: true, value: operationsViewOf(saved) };
  },
};

function withoutUndefined(input: OperationsInput): OperationsInput {
  return Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
}
