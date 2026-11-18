import { readGoogleDriveSettings, type GoogleDriveSettings, type LocalMongoSettings, type LocalSqlSettings, type ReadSqlSettings } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import type { GoogleDriveValues } from "@/models/GoogleDriveValues";
import type { SqlConnectionRow } from "@/models/SqlConnectionRow";
import { GoogleDrivePanel } from "./GoogleDrivePanel";
import { LocalMongoPanel } from "./LocalMongoPanel";
import { LocalSqlPanel } from "./LocalSqlPanel";
import { LocalSqlMemoryRow } from "./OperationsCards";
import { ReadSqlPanel } from "./ReadSqlPanel";

// Read SQL, Local SQL, Local Mongo and Google Drive, under one note on where the data goes (user decision 2026-10-18: said once, not five times). The
// Azure kinds are on Integrations and the agents' tool settings (web search, sandbox, browser, sensitive data) on Agents.
export async function DataTab({ db, current, readSql, localSql, localMongo, driveMessage }: { db: PowerLoomDb; current: string; readSql: ReadSqlSettings; localSql: LocalSqlSettings; localMongo: LocalMongoSettings; driveMessage: string | null }) {
  return (
    <>
      <p className="leak-note">Whatever an agent reads here goes to the model provider. Connect only data that may leave this PC, with read-only access. Each agent also needs its own switch on its config page.</p>
      <ReadSqlPanel key={current} enabled={readSql.enabled} connections={connectionRows(readSql)} />
      <LocalSqlPanel key={`local-${current}`} enabled={localSql.enabled} connections={connectionRows(localSql)} memory={<LocalSqlMemoryRow />} />
      <LocalMongoPanel key={`local-mongo-${current}`} enabled={localMongo.enabled} connections={connectionRows(localMongo)} />
      <GoogleDrivePanel key={`drive-${current}`} values={googleDriveValues(await readGoogleDriveSettings(db, current))} message={driveMessage} />
    </>
  );
}

// The browser never gets the secret or the token, only whether a secret is saved.
function googleDriveValues(drive: GoogleDriveSettings): GoogleDriveValues {
  return { enabled: drive.enabled, clientId: drive.clientId, hasClientSecret: drive.clientSecret.length > 0, account: drive.account, folders: drive.folders };
}

// The browser never gets a connection string, only what it points at.
function connectionRows(settings: ReadSqlSettings | LocalSqlSettings | LocalMongoSettings): SqlConnectionRow[] {
  return settings.connections.map((connection) => ({ name: connection.name, server: connection.server, database: connection.database, enabled: connection.enabled, hostPort: connection.hostPort ?? null }));
}
