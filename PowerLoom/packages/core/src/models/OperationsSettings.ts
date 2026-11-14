import type { SensitiveType } from "./SensitiveType";

// The operational settings that are one value for the whole PowerLoom (Settings in the Configuration app). A value that
// was never saved is null: the env variable the service started with is the default then, and a fresh install behaves
// as it did before these were settings.
export interface OperationsSettings {
  /** Tasks the agent-runner runs at once (RUNNER_MAX_PARALLEL_RUNS). */
  maxParallelRuns: number | null;
  /** Days the log of agents' tool calls (other than outside reads) is kept (TOOL_CALL_RETENTION_DAYS). */
  toolCallRetentionDays: number | null;
  /** Days the log of agents' reads outside PowerLoom is kept (DATA_ACCESS_RETENTION_DAYS). */
  dataAccessRetentionDays: number | null;
  /** Days the per-tool trace of a run no vault owns (a vault job, a chat, a deleted task or vault) is kept; no env default. */
  unattributedRunEventDays: number | null;
  /** Memory limit of a Local SQL Server container, in MB (SQL_LOCAL_MEMORY_MB). */
  sqlLocalMemoryMb: number | null;
  /** Minutes without a call after which a chat's MCP session is closed (MCP_IDLE_MINUTES). */
  mcpIdleMinutes: number | null;
  /** Minutes a provider's agents wait after a usage limit that names no reset time and left no subscription window to read it from (PROVIDER_LIMIT_FALLBACK_MINUTES). */
  providerLimitFallbackMinutes: number | null;
  /** The PowerLoom-wide sensitive data types hidden in screenshots and GIFs, in every vault (secrets is always among them); null = every default type. */
  alwaysHiddenTypes: SensitiveType[] | null;
}
