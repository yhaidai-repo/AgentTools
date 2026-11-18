import type { AgentIntegrationSpec } from "@agenttools/config";

// Local Mongo (user decision 2026-11-18): off for every agent and the chat until it is ticked in that agent's Config. The one
// grant gives the Mongo read tools the vault's local servers and mongo_write.
export const LOCAL_MONGO_INTEGRATION = "localMongo";

export const LOCAL_MONGO_SPEC: AgentIntegrationSpec = {
  key: LOCAL_MONGO_INTEGRATION,
  label: "Local Mongo (change a MongoDB on this PC)",
  description: "The agent may use the vault's Local Mongo connections (Configuration → Data → Local Mongo): MongoDB servers on this PC or in a container PowerLoom started. It reads them with mongo_describe, mongo_find and mongo_aggregate, as it reads Read Azure's Mongo accounts, and changes them with mongo_write: insertMany, updateMany, replaceOne and deleteMany in one transaction, with a dry run that rolls back (no empty filters, no server-side JavaScript). The host is checked on every call. Off for every agent until you grant it: grant it only to an agent that is meant to write.",
};
