import { PostgresAgentConfigStore, type AgentDefinition } from "@agenttools/config";
import { cache } from "react";
import { getPool } from "./db";

// The web UI is one client of AgentConfig; the agent-runner applies saved changes by itself.
export function getAgentConfig(): PostgresAgentConfigStore {
  return new PostgresAgentConfigStore(getPool());
}

// Every stored agent, read once per page render however many parts of the page ask.
export const listAgentDefinitions = cache((): Promise<AgentDefinition[]> => getAgentConfig().list());
