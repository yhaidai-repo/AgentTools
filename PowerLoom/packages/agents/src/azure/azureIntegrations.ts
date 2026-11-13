import type { AgentIntegrationSpec } from "@agenttools/config";

// Read Azure (user decisions 2026-10-12/14): one switch per kind on each agent, off by default. Azure access = the
// Azure MCP server's read tools; Cosmos DB and Mongo keep an allow-list of accounts in Settings.
export const AZURE_ACCESS_INTEGRATION = "azureAccess";
export const READ_COSMOS_INTEGRATION = "readCosmos";
export const READ_MONGO_INTEGRATION = "readMongo";
export const READ_SERVICE_BUS_INTEGRATION = "readServiceBus";

export const AZURE_INTEGRATION_SPECS: AgentIntegrationSpec[] = [
  {
    key: AZURE_ACCESS_INTEGRATION,
    label: "Azure access (read)",
    description: "The agent may read Azure with the vault's sign-in (Configuration → Integrations → Azure) through Microsoft's Azure MCP Server, read-only: App Insights and Log Analytics queries, metrics and activity logs, Service Bus queue and topic counts, resource groups and subscriptions. It sees what the signed-in account sees.",
  },
  {
    key: READ_COSMOS_INTEGRATION,
    label: "Read Azure: Cosmos DB",
    description: "The agent may list and query the vault's enabled Cosmos DB accounts (Configuration → Integrations → Cosmos DB) with the sign-in's read-only keys.",
  },
  {
    key: READ_MONGO_INTEGRATION,
    label: "Read Azure: Mongo",
    description: "The agent may list, find and aggregate documents in the vault's enabled Mongo resources (Configuration → Integrations → Mongo), read-only: Cosmos DB for MongoDB accounts with the read-only connection string the sign-in fetches at call time, other Mongo servers with their stored connection string.",
  },
  {
    key: READ_SERVICE_BUS_INTEGRATION,
    label: "Read Azure: Service Bus",
    description: "The agent may peek messages in the vault's enabled Service Bus namespaces (Configuration → Integrations → Service Bus) with each namespace's Listen-only connection string. Peek only; nothing is received. Counts come with Azure access.",
  },
];

// Every switch off: what each agent's defaults spread into its capabilities.
export const AZURE_INTEGRATIONS: Record<string, boolean> = Object.fromEntries(AZURE_INTEGRATION_SPECS.map((spec) => [spec.key, false]));
