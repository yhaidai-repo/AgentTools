import type { LocalMongoSettings, LocalSqlSettings, ReadAzureSettings, ReadSqlSettings } from "@powerloom/core";
import { DATA_AZURE_KINDS } from "@/lib/azureKindPages";
import { azureResourceRows } from "@/lib/azureResourceRows";
import type { SqlConnectionRow } from "@/models/SqlConnectionRow";
import { LocalMongoPanel } from "./LocalMongoPanel";
import { LocalSqlPanel } from "./LocalSqlPanel";
import { LocalSqlMemoryRow } from "./OperationsCards";
import { ReadAzurePanel } from "./ReadAzurePanel";
import { ReadSqlPanel } from "./ReadSqlPanel";

// Read SQL, Local SQL, Cosmos DB, Mongo and Local Mongo, under one note on where the data goes (user decision 2026-10-18: said once,
// not five times). The databases agents read are all here (user decision 2026-11-29): Cosmos DB and Mongo came from
// Integrations, where the Azure sign-in, Azure access, Service Bus and the Google account are; the vault's work hours are on
// Sync and the agents' tool settings (web search, sandbox, browser, sensitive data) on Agents.
export function DataTab({ current, readSql, localSql, localMongo, azure }: { current: string; readSql: ReadSqlSettings; localSql: LocalSqlSettings; localMongo: LocalMongoSettings; azure: ReadAzureSettings }) {
  return (
    <>
      <p className="leak-note">Whatever an agent reads here goes to the model provider. Connect only data that may leave this PC, with read-only access. Each agent also needs its own switch on its config page.</p>
      <ReadSqlPanel key={current} enabled={readSql.enabled} connections={connectionRows(readSql)} />
      <LocalSqlPanel key={`local-${current}`} enabled={localSql.enabled} connections={connectionRows(localSql)} memory={<LocalSqlMemoryRow />} />
      <ReadAzurePanel key={`azure-${current}`} kinds={DATA_AZURE_KINDS} enabledKinds={azure.enabledKinds} resources={azureResourceRows(azure)} />
      <LocalMongoPanel key={`local-mongo-${current}`} enabled={localMongo.enabled} connections={connectionRows(localMongo)} />
    </>
  );
}

// The browser never gets a connection string, only what it points at.
function connectionRows(settings: ReadSqlSettings | LocalSqlSettings | LocalMongoSettings): SqlConnectionRow[] {
  return settings.connections.map((connection) => ({ name: connection.name, server: connection.server, database: connection.database, enabled: connection.enabled, hostPort: connection.hostPort ?? null }));
}
