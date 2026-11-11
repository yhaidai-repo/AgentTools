import { DEFAULT_GLOBAL_SENSITIVE_TYPES, LOCKED_SENSITIVE_TYPE, SENSITIVE_TYPES, readAzureUserAccount, readBrowserSettings, readGlobalSensitiveTypes, readGoogleDriveSettings, readSensitiveSettings, type GoogleDriveSettings, type LocalSqlSettings, type ReadAzureSettings, type ReadSqlSettings, type SensitiveType } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import { loadImageOptions, loadSandbox } from "@/lib/sandboxSettings";
import { loadWebSearch } from "@/lib/webSearch";
import type { AzureResourceRow } from "@/models/AzureResourceRow";
import type { GoogleDriveValues } from "@/models/GoogleDriveValues";
import type { SqlConnectionRow } from "@/models/SqlConnectionRow";
import { BrowserForm } from "./BrowserForm";
import { GoogleDrivePanel } from "./GoogleDrivePanel";
import { LocalSqlPanel } from "./LocalSqlPanel";
import { LocalSqlMemoryRow } from "./OperationsCards";
import { ReadAzurePanel } from "./ReadAzurePanel";
import { ReadSqlPanel } from "./ReadSqlPanel";
import { SandboxForm } from "./SandboxForm";
import { SensitiveDataForm } from "./SensitiveDataForm";
import { WebSearchForm } from "./WebSearchForm";

// Read SQL, Local SQL, the Azure kinds and Google Drive, under one note on where the data goes (user decision 2026-10-18: said once, not five times).
export async function DataTab({ db, current, readSql, localSql, readAzure, driveMessage }: { db: PowerLoomDb; current: string; readSql: ReadSqlSettings; localSql: LocalSqlSettings; readAzure: ReadAzureSettings; driveMessage: string | null }) {
  return (
    <>
      <p className="leak-note">Whatever an agent reads here goes to the model provider. Connect only data that may leave this PC, with read-only access. Each agent also needs its own switch on its config page.</p>
      <ReadSqlPanel key={current} enabled={readSql.enabled} connections={connectionRows(readSql)} />
      <LocalSqlPanel key={`local-${current}`} enabled={localSql.enabled} connections={connectionRows(localSql)} memory={<LocalSqlMemoryRow />} />
      <ReadAzurePanel key={`azure-${current}`} enabledKinds={readAzure.enabledKinds} account={await readAzureUserAccount(db, current)} subscription={readAzure.subscription} resources={resourceRows(readAzure)} />
      <GoogleDrivePanel key={`drive-${current}`} values={googleDriveValues(await readGoogleDriveSettings(db, current))} message={driveMessage} />
      <WebSearchForm setting={await loadWebSearch()} />
      <SandboxForm key={`sandbox-${current}`} setting={await loadSandbox(current)} images={loadImageOptions()} />
      <BrowserForm key={`browser-${current}`} settings={await readBrowserSettings(db, current)} />
      <SensitiveDataForm key={`sensitive-${current}`} settings={await readSensitiveSettings(db, current)} globalChoices={[...DEFAULT_GLOBAL_SENSITIVE_TYPES]} globalHidden={await readGlobalSensitiveTypes(db)} lockedType={LOCKED_SENSITIVE_TYPE} optionalTypes={vaultSensitiveTypes()} />
    </>
  );
}

// What a vault adds on top of the PowerLoom-wide types (today phi).
function vaultSensitiveTypes(): SensitiveType[] {
  return SENSITIVE_TYPES.filter((type) => !(DEFAULT_GLOBAL_SENSITIVE_TYPES as readonly SensitiveType[]).includes(type));
}

// The browser never gets the secret or the token, only whether a secret is saved.
function googleDriveValues(drive: GoogleDriveSettings): GoogleDriveValues {
  return { enabled: drive.enabled, clientId: drive.clientId, hasClientSecret: drive.clientSecret.length > 0, account: drive.account, folders: drive.folders };
}

// The browser never gets a connection string, only what it points at.
function connectionRows(settings: ReadSqlSettings | LocalSqlSettings): SqlConnectionRow[] {
  return settings.connections.map((connection) => ({ name: connection.name, server: connection.server, database: connection.database, enabled: connection.enabled, hostPort: connection.hostPort ?? null }));
}

// What the page shows per account.
function resourceRows(settings: ReadAzureSettings): AzureResourceRow[] {
  return settings.resources.map((resource) => ({ name: resource.name, kind: resource.kind, display: resource.display, enabled: resource.enabled }));
}
