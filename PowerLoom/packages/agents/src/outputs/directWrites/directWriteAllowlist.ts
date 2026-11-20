import type { DirectWriteAllowance } from "./models/DirectWriteAllowance";

// The files that still write PowerLoom's tables straight from TypeScript (single write API, plan stage 1a), with how many writes each
// makes and which stage removes them. A new write in the runner or the apps goes through PowerLoom's API instead; to add one here
// is a decision, not a convenience. Each stage deletes its entries (the test fails on an entry that is stale).
export const DIRECT_WRITE_ALLOWLIST: DirectWriteAllowance[] = [
  { file: "AgentConfig/src/stores/PostgresAgentConfigStore.ts", writes: 3, reason: "stage 4: agent config store (own table and DDL)" },
  { file: "AgentUsage/src/stores/PostgresUsageStore.ts", writes: 2, reason: "telemetry: usage records" },
  { file: "PowerLoom/apps/mcp/src/chatBrowserOwners.ts", writes: 3, reason: "telemetry: chat browser leases (the plan keeps them direct)" },
  { file: "PowerLoom/packages/agents/src/AgentRunSession.ts", writes: 7, reason: "run lifecycle" },
  { file: "PowerLoom/packages/agents/src/demonstration/DemonstrationWriter.ts", writes: 3, reason: "stage 3b: database writes of a vault-writing file (not file writes: its note writes, if any, are PowerLoom endpoints since stage 3)" },
  { file: "PowerLoom/packages/agents/src/deps/demonstrationRename/columnRenames.ts", writes: 2, reason: "stage 4: finished startup renames, to move into EF migrations" },
  { file: "PowerLoom/packages/agents/src/deps/demonstrationRename/jsonRowRenames.ts", writes: 2, reason: "stage 4: finished startup renames, to move into EF migrations" },
  { file: "PowerLoom/packages/agents/src/deps/demonstrationRename/taskBodyRenames.ts", writes: 1, reason: "stage 4: finished startup renames, to move into EF migrations" },
  { file: "PowerLoom/packages/agents/src/resume/planConversation.ts", writes: 1, reason: "run lifecycle" },
  { file: "PowerLoom/packages/agents/src/tasks/commitStep.ts", writes: 1, reason: "stage 3b: the TS commit journal of the vault writers (tech writer, vault review, demonstration), whose database writes are still TypeScript" },
  { file: "PowerLoom/packages/agents/src/tasks/runOutputs.ts", writes: 1, reason: "stage 3b: addRunOutputs, the run-lines append that the vault writers and the toolset's final aggregation still make" },
  { file: "PowerLoom/packages/agents/src/techWriter/blockedDraft.ts", writes: 1, reason: "stage 3b: database writes of a vault-writing file (not file writes: its note writes, if any, are PowerLoom endpoints since stage 3)" },
  { file: "PowerLoom/packages/agents/src/techWriter/commitTechWriter.ts", writes: 3, reason: "stage 3b: database writes of a vault-writing file (not file writes: its note writes, if any, are PowerLoom endpoints since stage 3)" },
  { file: "PowerLoom/packages/agents/src/vaultCapture.ts", writes: 1, reason: "stage 3b: database writes of a vault-writing file (not file writes: its note writes, if any, are PowerLoom endpoints since stage 3)" },
  { file: "PowerLoom/packages/agents/src/vaultReview/commitVaultReview.ts", writes: 4, reason: "stage 3b: database writes of a vault-writing file (not file writes: its note writes, if any, are PowerLoom endpoints since stage 3)" },
  { file: "PowerLoom/packages/core/src/dataAccessLog.ts", writes: 1, reason: "telemetry (the plan keeps it direct)" },
  { file: "PowerLoom/packages/core/src/failureReports/insertFailureReport.ts", writes: 1, reason: "telemetry (the plan keeps it direct)" },
  { file: "PowerLoom/packages/core/src/logs/logEntries.ts", writes: 1, reason: "telemetry (the plan keeps it direct)" },
  { file: "PowerLoom/packages/core/src/runs.ts", writes: 2, reason: "dead writer, to delete" },
  { file: "PowerLoom/packages/core/src/settings.ts", writes: 1, reason: "stage 4: settings and agent config" },
  { file: "PowerLoom/packages/core/src/vaults.ts", writes: 2, reason: "stage 4: settings and agent config" },
  { file: "PowerLoom/scripts/Tests/restore.integration.mjs", writes: 4, reason: "integration test of the backup restore, seeds its own database" },
  { file: "PowerLoom/scripts/reserve-incomplete-usage.mts", writes: 2, reason: "operator script, run by hand against a database (not the runner)" },
  { file: "PowerLoom/scripts/seed-demo-vault.mts", writes: 5, reason: "operator script that seeds a demo vault (not the runner)" },
];
