import { config, type PowerLoomDb } from "@powerloom/db";
import { eq } from "drizzle-orm";
import type { AdoSettings } from "./models/AdoSettings";
import type { CleanupSettings } from "./models/CleanupSettings";
import type { ConfluenceStatus } from "./models/ConfluenceStatus";
import type { ImportRunStatus } from "./models/ImportRunStatus";
import type { ImportSettings } from "./models/ImportSettings";
import type { DevHubInstallation } from "./models/DevHubInstallation";
import type { DevHubSettings } from "./models/DevHubSettings";
import type { DevHubView } from "./models/DevHubView";
import type { StoredDevHubSettings } from "./models/StoredDevHubSettings";
import type { GitHubCheckStatus } from "./models/GitHubCheckStatus";
import type { GitHubSettings } from "./models/GitHubSettings";
import type { GoogleDriveSettings } from "./models/GoogleDriveSettings";
import type { PullRequestSettings } from "./models/PullRequestSettings";
import type { AzureUserAccount } from "./models/AzureUserAccount";
import type { ReadAzureSettings } from "./models/ReadAzureSettings";
import type { LocalMongoSettings } from "./models/LocalMongoSettings";
import type { LocalSqlSettings } from "./models/LocalSqlSettings";
import type { ReadSqlSettings } from "./models/ReadSqlSettings";
import type { RepoCommandSettings } from "./models/RepoCommandSettings";
import type { SandboxSettings } from "./models/SandboxSettings";
import type { SyncSettings } from "./models/SyncSettings";
import type { WebSearchSettings } from "./models/WebSearchSettings";

// Settings are per vault (user decision 2026-10-05): the key is `vault:<name>:<setting>`.
const ADO_KEY = "ado";
const SYNC_KEY = "sync";
// The Confluence API's own report at start (the fallback's env defaults); not the vault's `confluence` setting.
const CONFLUENCE_STATUS_KEY = "confluence";
const IMPORT_KEY = "import";
const IMPORT_STATUS_KEY = "importStatus";
const CLEANUP_KEY = "cleanup";
const PULL_REQUESTS_KEY = "pullRequests";
const READ_SQL_KEY = "readSql";
const LOCAL_SQL_KEY = "localSql";
const LOCAL_MONGO_KEY = "localMongo";
const READ_AZURE_KEY = "readAzure";
const GITHUB_KEY = "github";
// Written by the backend after each GitHub pull request check.
const GITHUB_STATUS_KEY = "githubStatus";
const GOOGLE_DRIVE_KEY = "googleDrive";
// "localStack": the stored key from before the rename to DevHub (2026-10-14): saved settings keep working.
const DEVHUB_KEY = "localStack";
const REPO_COMMANDS_KEY = "repoCommands";
// DevHub on the Windows host, as Docker containers reach it (DevHub/Start-DevHub.ps1).
export const DEFAULT_DEVHUB_URL = "http://host.docker.internal:47811";
// Written by the agent-runner (the user's sign-in for App Insights): the account the page shows, and the MSAL cache.
export const AZURE_USER_KEY = "azureUser";
export const AZURE_USER_TOKEN_CACHE_KEY = "azureUserTokenCache";

const DEFAULT_SYNC_SETTINGS: SyncSettings = {
  cron: "*/30 * * * *",
  maxItemsPerRun: 400,
  sprint: "current",
};

const DEFAULT_IMPORT_SETTINGS: ImportSettings = {
  cron: "*/5 * * * *",
  maxItemsPerRun: 50,
};

// The same defaults as PowerLoom's CleanupSettings (the buffers decided 2026-10-21).
const DEFAULT_CLEANUP_SETTINGS: CleanupSettings = {
  dryRun: true,
  closedPbiDays: 30,
  trashDays: 90,
  failedImportDays: 30,
  runEventDays: 90,
  failedRunEventDays: 180,
  browserArtefactDays: 14,
  failedRunBrowserArtefactDays: 60,
  sqlSnapshotDays: 30,
  sqlAutoBackupDays: 30,
  receivedReportDays: 90,
  storageLimitMb: 0,
};

const DEFAULT_PULL_REQUEST_SETTINGS: PullRequestSettings = {
  cron: "*/15 * * * *",
  maxPullRequestsPerRun: 50,
  repos: [],
};

export function vaultSettingKey(vault: string, setting: string): string {
  return `vault:${vault}:${setting}`;
}

const DEFAULT_ADO_SETTINGS: AdoSettings = { enabled: false, orgUrl: "", project: "", team: "", user: "", pat: "" };

// Null until the vault's integration was saved once.
export async function readAdoSettings(db: PowerLoomDb, vault: string): Promise<AdoSettings | null> {
  const stored = await readValue<Partial<AdoSettings>>(db, vaultSettingKey(vault, ADO_KEY));

  return stored ? { ...DEFAULT_ADO_SETTINGS, ...stored } : null;
}

export async function saveAdoSettings(db: PowerLoomDb, vault: string, settings: AdoSettings): Promise<void> {
  await saveValue(db, vaultSettingKey(vault, ADO_KEY), settings);
}

export async function readSyncSettings(db: PowerLoomDb, vault: string): Promise<SyncSettings> {
  const stored = await readValue<Partial<SyncSettings>>(db, vaultSettingKey(vault, SYNC_KEY));

  return { ...DEFAULT_SYNC_SETTINGS, ...stored };
}

export async function saveSyncSettings(db: PowerLoomDb, vault: string, settings: SyncSettings): Promise<void> {
  await saveValue(db, vaultSettingKey(vault, SYNC_KEY), settings);
}

// Sync pulls only the PBIs assigned to `user`, so it is required; the token too.
export function isAdoConfigured(settings: AdoSettings | null): settings is AdoSettings {
  return !!settings && [settings.orgUrl, settings.project, settings.team, settings.user, settings.pat].every(Boolean);
}

// Switched on and complete: only then do PBI sync, mail sync and pull request sync exist (user decision 2026-10-06).
export function isAdoActive(settings: AdoSettings | null): settings is AdoSettings {
  return isAdoConfigured(settings) && settings.enabled;
}

// What a sync, an import or a pull request check says while the vault's integration can't run one.
export async function adoIntegrationProblem(db: PowerLoomDb, vault: string): Promise<string | null> {
  return isAdoActive(await readAdoSettings(db, vault)) ? null : `The Azure DevOps integration of ${vault} is off or incomplete: see Settings.`;
}

export async function saveConfluenceStatus(db: PowerLoomDb, status: ConfluenceStatus): Promise<void> {
  await saveValue(db, CONFLUENCE_STATUS_KEY, status);
}

// Null until a worker has started with this build.
export async function readConfluenceStatus(db: PowerLoomDb): Promise<ConfluenceStatus | null> {
  return readValue<ConfluenceStatus>(db, CONFLUENCE_STATUS_KEY);
}

export async function readImportSettings(db: PowerLoomDb, vault: string): Promise<ImportSettings> {
  const stored = await readValue<Partial<ImportSettings>>(db, vaultSettingKey(vault, IMPORT_KEY));

  return { ...DEFAULT_IMPORT_SETTINGS, ...stored };
}

// The buffers PowerLoom's cleanup job reads (its CleanupSettings; key `cleanup`); dry run until switched off.
export async function readCleanupSettings(db: PowerLoomDb, vault: string): Promise<CleanupSettings> {
  const stored = await readValue<Partial<CleanupSettings>>(db, vaultSettingKey(vault, CLEANUP_KEY));

  return { ...DEFAULT_CLEANUP_SETTINGS, ...stored };
}

export async function saveImportSettings(db: PowerLoomDb, vault: string, settings: ImportSettings): Promise<void> {
  await saveValue(db, vaultSettingKey(vault, IMPORT_KEY), settings);
}

export async function saveImportStatus(db: PowerLoomDb, vault: string, status: ImportRunStatus): Promise<void> {
  await saveValue(db, vaultSettingKey(vault, IMPORT_STATUS_KEY), status);
}

// Null until the vault's pbi-import job has run once.
export async function readImportStatus(db: PowerLoomDb, vault: string): Promise<ImportRunStatus | null> {
  return readValue<ImportRunStatus>(db, vaultSettingKey(vault, IMPORT_STATUS_KEY));
}

export async function readPullRequestSettings(db: PowerLoomDb, vault: string): Promise<PullRequestSettings> {
  const stored = await readValue<Partial<PullRequestSettings>>(db, vaultSettingKey(vault, PULL_REQUESTS_KEY));

  return { ...DEFAULT_PULL_REQUEST_SETTINGS, ...stored };
}

export async function savePullRequestSettings(db: PowerLoomDb, vault: string, settings: PullRequestSettings): Promise<void> {
  await saveValue(db, vaultSettingKey(vault, PULL_REQUESTS_KEY), settings);
}

export async function readReadSqlSettings(db: PowerLoomDb, vault: string): Promise<ReadSqlSettings> {
  const stored = await readValue<Partial<ReadSqlSettings>>(db, vaultSettingKey(vault, READ_SQL_KEY));

  return { enabled: stored?.enabled ?? false, connections: stored?.connections ?? [] };
}

export async function readLocalSqlSettings(db: PowerLoomDb, vault: string): Promise<LocalSqlSettings> {
  const stored = await readValue<Partial<LocalSqlSettings>>(db, vaultSettingKey(vault, LOCAL_SQL_KEY));

  return { enabled: stored?.enabled ?? false, connections: stored?.connections ?? [] };
}

export async function readLocalMongoSettings(db: PowerLoomDb, vault: string): Promise<LocalMongoSettings> {
  const stored = await readValue<Partial<LocalMongoSettings>>(db, vaultSettingKey(vault, LOCAL_MONGO_KEY));

  return { enabled: stored?.enabled ?? false, connections: stored?.connections ?? [] };
}

/** What applies to the vault: its own settings over the DevHub installed with PowerLoom, if any. */
export async function readDevHubSettings(db: PowerLoomDb, vault: string, env: Readonly<Record<string, string | undefined>> = process.env): Promise<DevHubSettings> {
  return effectiveDevHubSettings(await readStoredDevHubSettings(db, vault), devHubInstallation(env));
}

export async function readDevHubView(db: PowerLoomDb, vault: string, env: Readonly<Record<string, string | undefined>> = process.env): Promise<DevHubView> {
  const stored = await readStoredDevHubSettings(db, vault);
  const installation = devHubInstallation(env);
  const { token, ...settings } = effectiveDevHubSettings(stored, installation);
  const usesInstallation = usesDevHubInstallation(stored, settings.url, installation);

  return {
    ...settings,
    hasToken: usesInstallation || token.length > 0,
    ownUrl: stored?.url ?? "",
    hasOwnToken: !!stored?.token,
    installationUrl: installation?.url ?? null,
    usesInstallation,
  };
}

// install.ps1's devhub choice writes both into .env. The Configuration app is told only that there is a token
// (DEVHUB_TOKEN_SET, docker-compose.yml): it shows the default and never calls DevHub.
function devHubInstallation(env: Readonly<Record<string, string | undefined>>): DevHubInstallation | null {
  const url = withoutTrailingSlashes(env.DEVHUB_URL?.trim() ?? "");
  const token = env.DEVHUB_TOKEN?.trim() ?? "";
  const hasToken = token.length > 0 || env.DEVHUB_TOKEN_SET === "true";

  return url && hasToken ? { url, token } : null;
}

function readStoredDevHubSettings(db: PowerLoomDb, vault: string): Promise<StoredDevHubSettings | null> {
  return readValue<StoredDevHubSettings>(db, vaultSettingKey(vault, DEVHUB_KEY));
}

// The one place the installation's default applies here (the backend's DevHubInstallationOptions.Apply follows the same
// rules): a vault's own URL and token win, and DevHub is on unless the vault switched it off.
function effectiveDevHubSettings(stored: StoredDevHubSettings | null, installation: DevHubInstallation | null): DevHubSettings {
  const url = stored?.url || installation?.url || DEFAULT_DEVHUB_URL;
  const token = installation && usesDevHubInstallation(stored, url, installation) ? installation.token : (stored?.token ?? "");

  return { enabled: stored?.enabled ?? installation !== null, url, token, buildUnpushedBranches: stored?.buildUnpushedBranches === true };
}

// The installation's token goes to the installation's DevHub only, never to another address a vault names.
function usesDevHubInstallation(stored: StoredDevHubSettings | null, url: string, installation: DevHubInstallation | null): boolean {
  return installation !== null && !stored?.token && withoutTrailingSlashes(url) === installation.url;
}

function withoutTrailingSlashes(url: string): string {
  return url.replace(/\/+$/, "");
}

export async function readGitHubSettings(db: PowerLoomDb, vault: string): Promise<GitHubSettings> {
  const stored = await readValue<Partial<GitHubSettings>>(db, vaultSettingKey(vault, GITHUB_KEY));

  return {
    enabled: stored?.enabled ?? false,
    token: stored?.token ?? "",
    owner: stored?.owner ?? "",
    login: stored?.login ?? "",
  };
}

export async function readGitHubCheckStatus(db: PowerLoomDb, vault: string): Promise<GitHubCheckStatus | null> {
  return readValue<GitHubCheckStatus>(db, vaultSettingKey(vault, GITHUB_STATUS_KEY));
}

// Like the backend's GitHubSettings.IsActive: switched on, with a token GitHub accepted.
export function isGitHubActive(settings: GitHubSettings): boolean {
  return settings.enabled && settings.token.length > 0 && settings.login.length > 0;
}

export async function readGoogleDriveSettings(db: PowerLoomDb, vault: string): Promise<GoogleDriveSettings> {
  const stored = await readValue<Partial<GoogleDriveSettings>>(db, vaultSettingKey(vault, GOOGLE_DRIVE_KEY));

  return { enabled: stored?.enabled ?? false, clientId: stored?.clientId ?? "", clientSecret: stored?.clientSecret ?? "", refreshToken: stored?.refreshToken ?? "", account: stored?.account ?? "", grantedScopes: stored?.grantedScopes ?? [], folders: stored?.folders ?? [] };
}

// Agents read Drive only while it is on, someone signed in and at least one folder is chosen.
export function isGoogleDriveReady(settings: GoogleDriveSettings): boolean {
  return settings.enabled && settings.clientId.length > 0 && settings.clientSecret.length > 0 && settings.refreshToken.length > 0 && settings.folders.length > 0;
}

export async function readReadAzureSettings(db: PowerLoomDb, vault: string): Promise<ReadAzureSettings> {
  const stored = await readValue<Partial<ReadAzureSettings>>(db, vaultSettingKey(vault, READ_AZURE_KEY));

  return { enabledKinds: stored?.enabledKinds ?? {}, resources: stored?.resources ?? [], subscription: stored?.subscription ?? "" };
}

// Null until the user signed in for this vault.
export function readAzureUserAccount(db: PowerLoomDb, vault: string): Promise<AzureUserAccount | null> {
  return readValue<AzureUserAccount>(db, vaultSettingKey(vault, AZURE_USER_KEY));
}

// Settings → AI providers, one for the whole PowerLoom (PowerLoom's API saves them; the agent-runner reads them): the Claude
// token, and the runner's report whether .env gave it the fallback CLAUDE_CODE_OAUTH_TOKEN (never the token itself).
export const CLAUDE_TOKEN_KEY = "claudeToken";

// Configuration → Agents → Web search, one for the whole PowerLoom (PowerLoom's API saves it; the agent-runner reads it per run).
export const WEB_SEARCH_KEY = "webSearch";
// SearXNG as the compose service `searxng` serves it to the other containers.
export const DEFAULT_SEARXNG_URL = "http://searxng:8080";

// The pace decided 2026-10-28: no daily limit; runs used 3 searches at most, so these only stop a run that loops.
const DEFAULT_WEB_SEARCH_SETTINGS: WebSearchSettings = {
  enabled: false,
  url: DEFAULT_SEARXNG_URL,
  language: "auto",
  maxSearchesPerRun: 20,
  minSecondsBetweenSearches: 5,
  cacheHours: 24,
};

export async function readWebSearchSettings(db: PowerLoomDb): Promise<WebSearchSettings> {
  const stored = await readValue<Partial<WebSearchSettings>>(db, WEB_SEARCH_KEY);

  return { ...DEFAULT_WEB_SEARCH_SETTINGS, ...stored };
}

// Configuration → Agents → Sandbox, per vault (PowerLoom's API saves it; the agent-runner reads it per run).
export const SANDBOX_KEY = "sandbox";
// The public registries only (user decision 2026-10-29: NuGet and npm); Deno's std and JSR are in the default too, so a repo with a deno.json restores. The runner adds the vault's own Azure DevOps feed hosts.
export const DEFAULT_PACKAGE_HOSTS = ["api.nuget.org", "registry.npmjs.org", "deno.land", "*.deno.land", "jsr.io", "*.jsr.io"];

export async function readSandboxSettings(db: PowerLoomDb, vault: string): Promise<SandboxSettings> {
  const stored = await readValue<Partial<SandboxSettings>>(db, vaultSettingKey(vault, SANDBOX_KEY));

  return { packageHosts: stored?.packageHosts ?? DEFAULT_PACKAGE_HOSTS, image: stored?.image ?? "" };
}

// Agents get search_web only while it is on and points at a SearXNG.
export function isWebSearchReady(settings: WebSearchSettings): boolean {
  return settings.enabled && settings.url.length > 0;
}
export const CLAUDE_ENV_TOKEN_KEY = "claudeEnvToken";

// Null until a token was saved in Settings.
export async function readClaudeToken(db: PowerLoomDb): Promise<string | null> {
  return (await readValue<{ token?: string }>(db, CLAUDE_TOKEN_KEY))?.token || null;
}

export async function saveClaudeEnvTokenReport(db: PowerLoomDb, present: boolean): Promise<void> {
  await saveValue(db, CLAUDE_ENV_TOKEN_KEY, { present });
}

// The vault's build and test commands per repo; no repo has any until they are saved.
export async function readRepoCommandSettings(db: PowerLoomDb, vault: string): Promise<RepoCommandSettings> {
  const stored = await readValue<Partial<RepoCommandSettings>>(db, vaultSettingKey(vault, REPO_COMMANDS_KEY));

  return { repos: stored?.repos ?? {} };
}

export async function saveRepoCommandSettings(db: PowerLoomDb, vault: string, settings: RepoCommandSettings): Promise<void> {
  await saveValue(db, vaultSettingKey(vault, REPO_COMMANDS_KEY), settings);
}

export async function readValue<T>(db: PowerLoomDb, key: string): Promise<T | null> {
  const rows = await db.select().from(config).where(eq(config.key, key));

  return (rows[0]?.value as T | undefined) ?? null;
}

export async function saveValue(db: PowerLoomDb, key: string, value: unknown): Promise<void> {
  await db
    .insert(config)
    .values({ key, value })
    .onConflictDoUpdate({ target: config.key, set: { value, updatedAt: new Date() } });
}
