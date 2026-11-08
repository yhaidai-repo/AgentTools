import { PostgresUsageStore } from "@agenttools/usage";
import { getPool } from "./db";

// Read side of AgentUsage (the runs' usage records and traces); the agent-runner writes them.
export function getUsageStore(): PostgresUsageStore {
  return new PostgresUsageStore(getPool());
}
