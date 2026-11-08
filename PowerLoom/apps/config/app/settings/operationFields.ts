import { MAX_MCP_IDLE_MINUTES, MAX_PARALLEL_RUNS_LIMIT, MAX_RETENTION_DAYS, MAX_SQL_LOCAL_MEMORY_MB, MIN_SQL_LOCAL_MEMORY_MB, type OperationsView } from "@powerloom/core";
import type { OperationField } from "@/models/OperationField";

// The fields of the cards for the global operational settings: the saved value (empty = never saved) and what applies
// meanwhile (the .env default, never the saved value).

export function capacityFields({ saved, defaults }: OperationsView): OperationField[] {
  return [
    {
      name: "maxParallelRuns", label: "Parallel runs", kind: "number", min: 1, max: MAX_PARALLEL_RUNS_LIMIT, value: saved.maxParallelRuns, fallback: defaults.maxParallelRuns,
      hint: `1 to ${MAX_PARALLEL_RUNS_LIMIT} tasks at once; lowering it never stops a running task, new ones wait. Runs on one repo and branch take turns, so tasks of one PBI don't share a worktree`,
    },
    {
      name: "mcpIdleMinutes", label: "Chat session idle minutes", kind: "number", min: 1, max: MAX_MCP_IDLE_MINUTES, value: saved.mcpIdleMinutes, fallback: defaults.mcpIdleMinutes,
      hint: "a chat's MCP session nobody called for this long is closed; the chat opens a new one with its next call",
    },
  ];
}

export function retentionFields({ saved, defaults }: OperationsView): OperationField[] {
  return [
    {
      name: "toolCallRetentionDays", label: "Tool call log", kind: "number", min: 1, max: MAX_RETENTION_DAYS, value: saved.toolCallRetentionDays, fallback: defaults.toolCallRetentionDays,
      hint: "days; repos, docs, web and PowerLoom's own tool calls, the bulk of the log",
    },
    {
      name: "dataAccessRetentionDays", label: "Outside reads log", kind: "number", min: 1, max: MAX_RETENTION_DAYS, value: saved.dataAccessRetentionDays, fallback: defaults.dataAccessRetentionDays,
      hint: "days; every read outside PowerLoom stays traceable (counts only, no data), and the failure reports",
    },
  ];
}

export function confluenceFields({ saved, defaults }: OperationsView): OperationField[] {
  return [
    {
      name: "confluenceSite", label: "Site", kind: "url", value: saved.confluenceSite, fallback: defaults.confluenceSite,
      hint: "the one trusted https address pages are fetched from", placeholder: "https://example.atlassian.net",
    },
    {
      name: "confluenceEmail", label: "Account email", kind: "email", value: saved.confluenceEmail, fallback: defaults.confluenceEmail,
      hint: "the Atlassian account whose API token is in .env", placeholder: "name@company.com",
    },
  ];
}

export function localSqlMemoryFields({ saved, defaults }: OperationsView): OperationField[] {
  return [
    {
      name: "sqlLocalMemoryMb", label: "Server memory", kind: "number", min: MIN_SQL_LOCAL_MEMORY_MB, max: MAX_SQL_LOCAL_MEMORY_MB, value: saved.sqlLocalMemoryMb, fallback: defaults.sqlLocalMemoryMb,
      hint: "MB per Local SQL Server container, applied when a server is provisioned; running servers keep theirs",
    },
  ];
}
