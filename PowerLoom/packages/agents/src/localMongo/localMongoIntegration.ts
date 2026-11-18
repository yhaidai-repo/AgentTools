import type { AgentIntegrationSpec } from "@agenttools/config";

// Local Mongo (user decision 2026-11-18): off for every agent and the chat until it is ticked in that agent's Config. Stage 1
// gives the Mongo read tools the vault's local servers; the writing tool of stage 2 will sit behind the same grant.
export const LOCAL_MONGO_INTEGRATION = "localMongo";

export const LOCAL_MONGO_SPEC: AgentIntegrationSpec = {
  key: LOCAL_MONGO_INTEGRATION,
  label: "Local Mongo (a MongoDB on this PC)",
  description: "The agent may use the vault's Local Mongo connections (Configuration → Data → Local Mongo): MongoDB servers on this PC or in a container PowerLoom started. For now it reads them with mongo_describe, mongo_find and mongo_aggregate, as it reads Read Azure's Mongo accounts. The host is checked on every call. Off for every agent until you grant it.",
};
