import { loadSprintChoices } from "@powerloom/ado";
import { FRAMEWORK_ID, isAdoActive, readBrowserSettings, readSensitiveSettings, GLOBAL_SENSITIVE_TYPES, SENSITIVE_TYPES, isGitHubActive, listVaultRepos, readGitHubCheckStatus, readAdoSettings, readCleanupSettings, readConfluenceStatus, readCurrentSprint, readImportSettings, readImportSourceActivity, readImportStatus, readAzureUserAccount, readDevHubSettings, readGitHubSettings, readGoogleDriveSettings, readLocalSqlSettings, readPullRequestSettings, readReadAzureSettings, readReadSqlSettings, readRepoCommandSettings, readSyncSettings, readVault, type AdoSettings, type ConfluenceStatus, type GitHubSettings, type GoogleDriveSettings, type LocalSqlSettings, type ReadAzureSettings, type ReadSqlSettings, type RepoRow } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import { NoVault } from "@/components/NoVault";
import { getAgentConfig } from "@/lib/agentConfig";
import { loadAiProviders, loadChatApps, type ProviderStatus } from "@/lib/aiProviders";
import { loadImageOptions, loadSandbox } from "@/lib/sandboxSettings";
import { loadWebSearch } from "@/lib/webSearch";
import { spentToday } from "@/lib/budgetUsage";
import { managementUrl } from "@/lib/appUrls";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { readPromptFile } from "@/lib/promptFiles";
import { loadPromptVersions } from "@/lib/promptVersions";
import type { AdoIntegrationValues } from "@/models/AdoIntegrationValues";
import type { GitHubValues } from "@/models/GitHubValues";
import type { GoogleDriveValues } from "@/models/GoogleDriveValues";
import type { AzureResourceRow } from "@/models/AzureResourceRow";
import type { SettingsTabMark } from "@/models/SettingsTabMark";
import type { SqlConnectionRow } from "@/models/SqlConnectionRow";
import { AdoIntegrationForm } from "./AdoIntegrationForm";
import { ChatAppForm } from "./ChatAppForm";
import { ClaudeTokenForm } from "./ClaudeTokenForm";
import { SandboxForm } from "./SandboxForm";
import { BrowserForm } from "./BrowserForm";
import { SensitiveDataForm } from "./SensitiveDataForm";
import { WebSearchForm } from "./WebSearchForm";
import { CodexConnectForm } from "./CodexConnectForm";
import { CleanupSettingsForm } from "./CleanupSettingsForm";
import { DevHubForm } from "./DevHubForm";
import { GitHubForm } from "./GitHubForm";
import { GoogleDrivePanel } from "./GoogleDrivePanel";
import { FrameworkForm } from "./FrameworkForm";
import { GlobalAgentForm } from "./GlobalAgentForm";
import { ImportSettingsForm } from "./ImportSettingsForm";
import { ImportStatus } from "./ImportStatus";
import { PullRequestSettingsForm } from "./PullRequestSettingsForm";
import { ReadAzurePanel } from "./ReadAzurePanel";
import { LocalSqlPanel } from "./LocalSqlPanel";
import { ReadSqlPanel } from "./ReadSqlPanel";
import { RepositoriesPanel } from "./RepositoriesPanel";
import { SettingsForm } from "./SettingsForm";
import { SETTINGS_TABS, SettingsTabs, type SettingsTab } from "./SettingsTabs";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ tab?: string; show?: string; drive?: string }>;

// The settings of the vault picked at the top, one tab per area (user decision 2026-10-18); each card has its feature's
// switch in its head and its Save at its foot.
export default async function SettingsPage({ searchParams }: { searchParams: SearchParams }) {
  const db = getDb();
  const current = await currentVault();

  if (!current) {
    return <NoVault title="Settings" />;
  }

  const params = await searchParams;
  const tab = SETTINGS_TABS.find((choice) => choice.key === params.tab)?.key ?? "ado";
  const ado = await readAdoSettings(db, current);
  const repos = await listVaultRepos(db, current);
  const readSql = await readReadSqlSettings(db, current);
  const localSql = await readLocalSqlSettings(db, current);
  const readAzure = await readReadAzureSettings(db, current);
  const devHub = await readDevHubSettings(db, current);
  const github = await readGitHubSettings(db, current);
  const providers = await loadAiProviders();
  const marks = await tabMarks(db, current, { adoActive: isAdoActive(ado), gitHubActive: isGitHubActive(github), repos, readSql, localSql, readAzure, devHubOn: devHub.enabled, providers });

  return (
    <>
      <div className="page-head"><h1>Settings</h1><span className="hint">vault <code>{current}</code></span></div>
      <SettingsTabs active={tab} marks={marks} />
      {tab === "ado" && <AdoIntegrationForm key={current} values={integrationValues(ado)} />}
      {tab === "github" && <GitHubForm key={`github-${current}-${github.owner}-${github.login}`} values={gitHubValues(github)} />}
      {tab === "sync" && <SyncTab db={db} current={current} ado={isAdoActive(ado) ? ado : null} github={isGitHubActive(github) ? github : null} repos={repos} />}
      {tab === "repos" && <RepositoriesPanel repos={repos} commands={await readRepoCommandSettings(db, current)} reposRoot={process.env.REPOS_ROOT?.trim() || null} adoActive={isAdoActive(ado)} show={["on", "off"].includes(params.show ?? "") ? params.show! : "all"} />}
      {tab === "data" && <DataTab db={db} current={current} readSql={readSql} localSql={localSql} readAzure={readAzure} driveMessage={params.drive ?? null} />}
      {tab === "devhub" && <DevHubForm key={`stack-${current}`} values={{ enabled: devHub.enabled, url: devHub.url, hasToken: devHub.token.length > 0 }} />}
      {tab === "agents" && <AgentsTab />}
      {tab === "ai" && <AiProvidersTab providers={providers} />}
      <p className="env-line">From .env, restart to change: backlog vault <code>{process.env.VAULT_PATH ?? "not set"}</code> (a folder per vault) · Confluence <ConfluenceAccess status={await readConfluenceStatus(db)} /></p>
    </>
  );
}

interface MarkInputs {
  adoActive: boolean;
  gitHubActive: boolean;
  repos: RepoRow[];
  readSql: ReadSqlSettings;
  localSql: LocalSqlSettings;
  readAzure: ReadAzureSettings;
  devHubOn: boolean;
  providers: ProviderStatus[] | null;
}

// Each tab's dot and count; Sync pulses amber while a mail source has been quiet for over a day.
async function tabMarks(db: PowerLoomDb, current: string, inputs: MarkInputs): Promise<Partial<Record<SettingsTab, SettingsTabMark>>> {
  const isQuiet = inputs.adoActive && (await readImportSourceActivity(db, current)).some((activity) => activity.isQuiet);
  const dataOn = inputs.readSql.enabled || inputs.localSql.enabled || Object.values(inputs.readAzure.enabledKinds).some(Boolean);

  return {
    ado: { dot: inputs.adoActive ? "ok" : "off" },
    github: { dot: inputs.gitHubActive ? "ok" : "off" },
    sync: { dot: !inputs.adoActive && !inputs.gitHubActive ? "off" : isQuiet ? "warn" : "ok" },
    repos: { count: `${inputs.repos.filter((row) => !row.excluded).length}/${inputs.repos.length}` },
    data: { dot: dataOn ? "ok" : "off" },
    devhub: { dot: inputs.devHubOn ? "ok" : "off" },
    ai: { dot: inputs.providers?.some((provider) => provider.connected) ? "ok" : "warn" },
  };
}

// Each sync of an integration that is configured (user decisions 2026-10-06, 2026-10-26: Azure DevOps' PBI sync and mail
// import; one Pull requests card for Azure DevOps and GitHub, their enabled repos as chips), and the artefact cleanup,
// which needs neither.
async function SyncTab({ db, current, ado, github, repos }: { db: PowerLoomDb; current: string; ado: AdoSettings | null; github: GitHubSettings | null; repos: RepoRow[] }) {
  return (
    <>
      {ado ? <AdoSyncs db={db} current={current} ado={ado} /> : <p className="quiet-line">PBI sync and mail import need the Azure DevOps integration: set it up in the Azure DevOps tab.</p>}
      {ado || github ? <PullRequestsCard db={db} current={current} ado={ado} github={github} repos={repos} /> : <p className="quiet-line">Pull requests need Azure DevOps or GitHub: set one up in its tab.</p>}
      <CleanupSettingsForm key={`cleanup-${current}`} settings={await readCleanupSettings(db, current)} />
    </>
  );
}

async function PullRequestsCard({ db, current, ado, github, repos }: { db: PowerLoomDb; current: string; ado: AdoSettings | null; github: GitHubSettings | null; repos: RepoRow[] }) {
  const vault = (await readVault(db, current))!;
  const enabled = repos.filter((row) => !row.excluded);
  const adoNames = ado ? enabled.filter((row) => row.kind === "ado").map((row) => row.name) : [];
  const gitHubNames = github ? enabled.filter((row) => row.kind === "github").map((row) => `${row.adoProject}/${row.name}`) : [];
  const gitHubCheck = github ? { status: await readGitHubCheckStatus(db, current) } : null;

  return <PullRequestSettingsForm key={`prs-${current}`} enabled={vault.features.pullRequests} settings={await readPullRequestSettings(db, current)} repoNames={[...adoNames, ...gitHubNames]} gitHubCheck={gitHubCheck} />;
}

async function AdoSyncs({ db, current, ado }: { db: PowerLoomDb; current: string; ado: AdoSettings }) {
  const vault = (await readVault(db, current))!;
  const sync = await readSyncSettings(db, current);
  const importStatus = <ImportStatus status={await readImportStatus(db, current)} activity={await readImportSourceActivity(db, current)} />;

  return (
    <>
      <SettingsForm key={current} enabled={vault.features.adoSync} sync={sync} sprintOptions={await loadSprintChoices(ado)} currentSprint={await readCurrentSprint(db, current)} />
      <ImportSettingsForm key={`import-${current}`} enabled={vault.features.mailSync} importFolder={vault.importFolder} inboxPath={process.env.IMPORT_INBOX_PATH ?? "the import inbox"} settings={await readImportSettings(db, current)} status={importStatus} />
    </>
  );
}

// One section for the whole PowerLoom, the same on every vault's page (nothing about providers at installation).
async function AiProvidersTab({ providers }: { providers: ProviderStatus[] | null }) {
  return (
    <>
      <p className="quiet-line">These settings are for the whole PowerLoom, not only this vault.</p>
      <ClaudeTokenForm status={providers?.find((provider) => provider.provider === "anthropic") ?? null} />
      <CodexConnectForm status={providers?.find((provider) => provider.provider === "openai-codex") ?? null} />
      <ChatAppForm apps={await loadChatApps()} />
    </>
  );
}

// Read SQL, Local SQL, the Azure kinds and Google Drive, under one note on where the data goes (user decision 2026-10-18: said once, not five times).
async function DataTab({ db, current, readSql, localSql, readAzure, driveMessage }: { db: PowerLoomDb; current: string; readSql: ReadSqlSettings; localSql: LocalSqlSettings; readAzure: ReadAzureSettings; driveMessage: string | null }) {
  return (
    <>
      <p className="leak-note">Whatever an agent reads here goes to the model provider. Connect only data that may leave this PC, with read-only access. Each agent also needs its own switch on its config page.</p>
      <ReadSqlPanel key={current} enabled={readSql.enabled} connections={connectionRows(readSql)} />
      <LocalSqlPanel key={`local-${current}`} enabled={localSql.enabled} connections={connectionRows(localSql)} />
      <ReadAzurePanel key={`azure-${current}`} enabledKinds={readAzure.enabledKinds} account={await readAzureUserAccount(db, current)} subscription={readAzure.subscription} resources={resourceRows(readAzure)} />
      <GoogleDrivePanel key={`drive-${current}`} values={googleDriveValues(await readGoogleDriveSettings(db, current))} message={driveMessage} />
      <WebSearchForm setting={await loadWebSearch()} />
      <SandboxForm key={`sandbox-${current}`} setting={await loadSandbox(current)} images={loadImageOptions()} />
      <BrowserForm key={`browser-${current}`} settings={await readBrowserSettings(db, current)} />
      <SensitiveDataForm key={`sensitive-${current}`} settings={await readSensitiveSettings(db, current)} globalTypes={[...GLOBAL_SENSITIVE_TYPES]} optionalTypes={SENSITIVE_TYPES.filter((type) => !GLOBAL_SENSITIVE_TYPES.includes(type))} />
    </>
  );
}

// The browser never gets the secret or the token, only whether a secret is saved.
function googleDriveValues(drive: GoogleDriveSettings): GoogleDriveValues {
  return { enabled: drive.enabled, clientId: drive.clientId, hasClientSecret: drive.clientSecret.length > 0, account: drive.account, folders: drive.folders };
}

// The browser never gets the token, only whether one is saved.
function gitHubValues(github: GitHubSettings): GitHubValues {
  return { enabled: github.enabled, owner: github.owner, login: github.login, hasToken: github.token.length > 0 };
}

function integrationValues(ado: AdoSettings | null): AdoIntegrationValues {
  return { enabled: ado?.enabled ?? false, orgUrl: ado?.orgUrl ?? "", project: ado?.project ?? "", team: ado?.team ?? "", user: ado?.user ?? "", hasPat: !!ado?.pat };
}

// The browser never gets a connection string, only what it points at.
function connectionRows(settings: ReadSqlSettings | LocalSqlSettings): SqlConnectionRow[] {
  return settings.connections.map((connection) => ({ name: connection.name, server: connection.server, database: connection.database, enabled: connection.enabled }));
}

// What the page shows per account.
function resourceRows(settings: ReadAzureSettings): AzureResourceRow[] {
  return settings.resources.map((resource) => ({ name: resource.name, kind: resource.kind, display: resource.display, enabled: resource.enabled }));
}

// As the worker reported it at startup (it holds the token): the account, or what to set.
function ConfluenceAccess({ status }: { status: ConfluenceStatus | null }) {
  if (!status) {
    return <>unknown (restart the worker)</>;
  }

  return status.email ? <>set ({status.email})</> : <span className="text-warn">missing (CONFLUENCE_EMAIL, CONFLUENCE_API_TOKEN)</span>;
}

// The agents' shared settings: the daily budget and the shared framework their prompts pull in.
async function AgentsTab() {
  const global = await getAgentConfig().getGlobal();
  const versions = await loadPromptVersions(FRAMEWORK_ID);

  return (
    <>
      <GlobalAgentForm global={global} spentTodayUsd={await spentToday()} agentsUrl={`${managementUrl()}/agents`} />
      <FrameworkForm
        stored={global.framework ?? ""}
        storedVersion={global.frameworkVersion ?? 0}
        file={await readPromptFile(FRAMEWORK_ID)}
        versions={versions.map((row) => ({ version: row.version, text: row.text, createdAt: row.createdAt }))}
        replacedAt={global.frameworkReplacedAt}
      />
    </>
  );
}
