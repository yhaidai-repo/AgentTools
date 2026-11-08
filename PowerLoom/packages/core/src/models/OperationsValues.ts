// The operational settings as they apply: the saved value, else the env default, else the built-in one.
export interface OperationsValues {
  maxParallelRuns: number;
  toolCallRetentionDays: number;
  dataAccessRetentionDays: number;
  sqlLocalMemoryMb: number;
  mcpIdleMinutes: number;
}
