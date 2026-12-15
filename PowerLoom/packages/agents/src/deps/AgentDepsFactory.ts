import { AdoClient } from "@powerloom/ado";
import { AzureMcpServer, CosmosConnectionStrings, ServiceBusPeeker, type AzureMcpStart, type AzureToolServer, type AzureUserLogin } from "@powerloom/azure";
import { DEFAULT_SEARXNG_URL, RETIRED_AGENT_IDS, confluenceProblem, isAdoActive, isGitHubActive, isGoogleDriveReady, isWebSearchReady, readAdoSettings, readBrowserSettings, readAzureUserAccount, readDevHubSettings, readEffectiveConfluence, readGitHubSettings, readGoogleDriveSettings, readLocalMongoSettings, readLocalSqlSettings, readReadAzureSettings, readReadSqlSettings, readSandboxSettings, readWebSearchSettings, skillFoldersOf, trustedSite, usableLocalConnections, usableLocalMongoConnections, vaultBacklogRoot } from "@powerloom/core";
import { ConfluenceClient } from "@powerloom/confluence";
import type { PowerLoomDb } from "@powerloom/db";
import { BrowserClient } from "@powerloom/browser";
import { DevHubClient } from "@powerloom/devhub";
import { SandboxClient } from "@powerloom/sandbox";
import { LocalMongoHostGate, MongoReader, MongoSeeder, MongoWriter } from "@powerloom/mongo";
import { cachedProvisionedHosts, SqlReader, SqlWriter } from "@powerloom/sql";
import { docsVaultOf } from "./docsVaultOf";
import { PostgresAgentConfigStore, type AgentDefinition, type AgentsGlobal } from "@agenttools/config";
import { RepoCache, worktreeFolderName, type RuntimeRegistry } from "@agenttools/runtime";
import { canStillBeTried, importLeftoverRun } from "./importLeftoverRun";
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { PostgresUsageStore, PriceBook } from "@agenttools/usage";
import type { Pool } from "pg";
import { AccessRequests } from "../AccessRequests";
import { DataAccessLog } from "../DataAccessLog";
import { DocUsageLog } from "../DocUsageLog";
import { GitHubApi } from "../github/GitHubApi";
import { GoogleDriveClient } from "../googleDrive/GoogleDriveClient";
import type { AgentDeps } from "../models/AgentDeps";
import type { ConfluenceAccess } from "../models/ConfluenceAccess";
import { ProviderConnections } from "../providerConnections";
import { SharedAzureServers } from "./SharedAzureServers";
import { azureNamespacesOf } from "./azureNamespacesOf";
import { startOrClose } from "./startOrClose";
import { withinTime } from "./withinTime";
import { loadCaptureRules } from "../vaultCapture";
import { adoFeedCredential, adoFeedHosts } from "../sandbox/adoFeedCredential";
import { sandboxMongoHosts } from "../sandbox/sandboxMongoHosts";
import { sandboxSqlHosts } from "../sandbox/sandboxSqlHosts";
import { readBuildCommands, readRepoSetups } from "../sandbox/buildCommandSettings";
import { feedCredentialOf, feedHostsOf, readPackageFeeds } from "../sandbox/packageFeeds";
import { repoGitAuth } from "./env";
import { SearchThrottle } from "../webSearch/SearchThrottle";
import { NotInstalledSearchClient } from "../webSearch/NotInstalledSearchClient";
import type { WebSearchClient } from "../webSearch/models/WebSearchClient";
import { SearxngClient } from "../webSearch/SearxngClient";
import { openVaultActionRegistry } from "../userActions/openVaultActionRegistry";
import type { DepsEnv } from "./models/DepsEnv";
import { disableRetiredAgents } from "./retiredAgents";
import { migrateReviewSkills } from "./migrateReviewSkills";
import { restoreReleasedAgents } from "./restoreReleasedAgents";
import { renameStoredDemonstration } from "./demonstrationRename/renameStoredDemonstration";
import { withShippedFields, withShippedFramework } from "./shippedDefaults";

const REPO_REFRESH_MINUTES = 30;
const SHARED_AZURE_WAIT_MS = 30_000;
const RUN_AZURE_WAIT_MS = 60_000;

type IntegrationCheck = (integration: string) => boolean;

type SharedDeps = Omit<AgentDeps, "repoCache" | "docsRoot" | "vaultRoot" | "docsVault" | "docsVaultName" | "docUsageLog" | "sql" | "localSql" | "localMongo" | "github" | "googleDrive" | "azure" | "devHub" | "browser" | "ado" | "sandbox" | "webSearch" | "confluence">;

// Builds what a run or a chat session needs for one vault (the runner's deps, shared with the MCP server since the
// powerloom-mcp design, 2026-10-23): the vault's docs and backlog, its repo cache, and every integration the vault has
// switched on, read fresh per call so a switch flipped in Settings counts from the next run.
export class AgentDepsFactory {
  readonly config: PostgresAgentConfigStore;
  readonly usageStore: PostgresUsageStore;
  private readonly shared: SharedDeps;
  private readonly sqlReader = new SqlReader();
  private readonly sqlWriter = new SqlWriter(undefined, undefined, cachedProvisionedHosts(sandboxSqlHosts(() => (this.env.sandbox ? this.sandboxClientFor(this.env.sandbox) : null))));
  private readonly mongoReader = new MongoReader();
  private readonly localMongoGate = new LocalMongoHostGate(cachedProvisionedHosts(sandboxMongoHosts(() => (this.env.sandbox ? this.sandboxClientFor(this.env.sandbox) : null))));
  private readonly localMongoWriter = new MongoWriter(this.localMongoGate);
  private readonly localMongoSeeder = new MongoSeeder(this.localMongoGate);
  // One cache per vault (it remembers when each repo was fetched).
  private readonly repoCaches = new Map<string, RepoCache>();
  // Each vault's git sign-in as its last run read it; its cache reads it on every git command.
  private readonly repoAuth = new Map<string, string[]>();
  private sandboxClient: SandboxClient | null = null;
  private browserClient: BrowserClient | null = null;
  // The Azure MCP server per vault when the host serves many short sessions (the MCP server); null: one per run.
  private readonly sharedAzure: SharedAzureServers<AzureMcpServer> | null;
  // One pace for every run of this host: the searches all leave from this machine.
  private readonly searchThrottle = new SearchThrottle();

  private constructor(
    private readonly db: PowerLoomDb,
    private readonly pool: Pool,
    private readonly env: DepsEnv,
    readonly azureLogin: AzureUserLogin,
    runtimes: RuntimeRegistry,
    captureRules: AgentDeps["captureRules"],
    shareAzureServers: boolean,
  ) {
    this.sharedAzure = shareAzureServers ? new SharedAzureServers((options) => AzureMcpServer.start(options)) : null;
    this.config = new PostgresAgentConfigStore(pool);
    this.usageStore = new PostgresUsageStore(pool);
    this.shared = {
      db,
      config: this.config,
      runtimes,
      connections: ProviderConnections.forRunner(db, () => runtimes.providers()),
      usageStore: this.usageStore,
      prices: new PriceBook(),
      docsExclude: env.docsExclude,
      skillFolders: () => skillFoldersOf(db, env.skillFolders, env.userSkillsRoot),
      repoCacheRoot: env.repoCacheRoot,
      pcCheckouts: env.pcCheckouts,
      userActions: openVaultActionRegistry(db, env.actionBuilds),
      captureRules,
      vaults: { root: env.vaultsRoot, writer: (vault: string) => docsVaultOf(`${env.vaultsRoot}/${vault}`, vault, env.powerloomUrl) },
      accessLog: new DataAccessLog(db),
      outside: { log: new DataAccessLog(db), requests: new AccessRequests(env.powerloomUrl) },
      powerloomUrl: env.powerloomUrl,
    };
  }

  static async create(db: PowerLoomDb, pool: Pool, env: DepsEnv, hosts: { azureLogin: AzureUserLogin; runtimes: RuntimeRegistry; shareAzureServers?: boolean }): Promise<AgentDepsFactory> {
    const captureRules = await loadCaptureRules(env.captureHome);

    if (!captureRules) {
      console.error("VAULT_CAPTURE_HOME is not set: agents get no vault_capture tool");
    }

    return new AgentDepsFactory(db, pool, env, hosts.azureLogin, hosts.runtimes, captureRules, hosts.shareAzureServers === true);
  }

  /** The usage and config schemas, what an older version stored under a name since changed, and every agent the code
   *  defines: a new one is added, the user's settings are kept, and what the code ships (prompt, skills, pipeline,
   *  framework) replaces what an older version stored. */
  async ensureStores(agents: AgentDefinition[], global: AgentsGlobal): Promise<void> {
    await this.usageStore.ensureSchema();
    await this.config.ensureSchema();
    await renameStoredDemonstration(this.pool);
    await restoreReleasedAgents(this.config, agents);
    await this.config.ensureDefaults(await withShippedFields(agents), await withShippedFramework(global));
    await disableRetiredAgents(this.config, RETIRED_AGENT_IDS);
    await migrateReviewSkills(this.config);
  }

  // The run reads docs from its vault, writes drafts, merges and the usage log into it, and reads the PBI note from the
  // vault's backlog. PowerLoom's note endpoints keep every write inside the vault; the tech-writer's tools refuse draft/ and root files.
  async forVault(vault: string, agentId: string): Promise<AgentDeps> {
    const root = `${this.env.vaultsRoot}/${vault}`;

    return {
      ...this.shared,
      repoCache: await this.repoCacheOf(vault),
      docsRoot: root,
      vaultRoot: vaultBacklogRoot(this.env.backlogMount, vault),
      docsVault: docsVaultOf(root, vault, this.env.powerloomUrl),
      docsVaultName: vault,
      docUsageLog: new DocUsageLog(`${root}/.usage/usage.jsonl`),
      sql: await this.sqlAccessOf(vault),
      localSql: await this.localSqlAccessOf(vault),
      localMongo: await this.localMongoAccessOf(vault),
      github: await this.gitHubAccessOf(vault),
      googleDrive: await this.googleDriveAccessOf(vault),
      devHub: await this.devHubAccessOf(vault),
      browser: await this.browserAccessOf(vault),
      ado: await this.adoAccessOf(vault),
      sandbox: await this.sandboxAccessOf(vault),
      webSearch: await this.webSearchAccess(),
      confluence: await this.confluenceAccessOf(vault),
      azure: await this.azureAccessOf(vault, await this.integrationsOf(agentId)),
    };
  }

  // The vault's own Confluence account (user decision 2026-11-09), else the old PowerLoom-wide one from .env until the vault
  // saves its own. Read for each run or chat session, so a change counts from the next one; while the vault's integration
  // is off or incomplete there is no client and the tools answer with why.
  private async confluenceAccessOf(vault: string): Promise<ConfluenceAccess> {
    const settings = await readEffectiveConfluence(this.db, vault);
    const problem = confluenceProblem(settings, vault);

    if (problem) {
      return { client: null, site: null, problem };
    }

    const site = trustedSite(settings.site) ?? settings.site;

    return { client: new ConfluenceClient({ email: settings.email.trim(), apiToken: settings.apiToken.trim(), site }), site, problem: null };
  }

  private async integrationsOf(agentId: string): Promise<IntegrationCheck> {
    const agent = await this.config.get(agentId);

    return (integration) => agent?.capabilities.integrations?.[integration] === true;
  }

  // The deps' Azure MCP server process ends with the run or session; a close that fails is logged, the outcome stands.
  async closeAzure(azure: AgentDeps["azure"]): Promise<void> {
    if (this.sharedAzure) {
      return;
    }

    try {
      await azure?.server?.close();
    } catch (error) {
      console.error("the Azure MCP server did not close:", error);
    }
  }

  // The Azure MCP server runs for the run with the vault's sign-in: its `az` shim asks this host for tokens
  // (POWERLOOM_RUNNER_URL with this start's secret, the vault), the tenant is the signed-in account's. The Mongo reads take the same sign-in's
  // tokens; the Service Bus peeks use each namespace's own connection string from Settings. Nobody signed in = every
  // call answers `denied`, which asks the user to sign in.
  private async azureAccessOf(vault: string, integrationOn: IntegrationCheck): Promise<AgentDeps["azure"]> {
    const settings = await readReadAzureSettings(this.db, vault);
    const namespaces = azureNamespacesOf(settings, integrationOn);
    const mongoOn = settings.enabledKinds.mongo === true;
    const serviceBusOn = settings.enabledKinds.serviceBus === true;

    if (namespaces.length === 0 && !mongoOn && !serviceBusOn) {
      return null;
    }

    const account = await readAzureUserAccount(this.db, vault);
    const env = { POWERLOOM_RUNNER_URL: this.env.azureTokenUrl, POWERLOOM_AZURE_TOKEN_SECRET: this.env.azureTokenSecret, POWERLOOM_AZURE_VAULT: vault, AZURE_TOKEN_CREDENTIALS: "AzureCliCredential", AZURE_TENANT_ID: account?.tenantId ?? "", AZURE_SUBSCRIPTION_ID: settings.subscription };
    const token = (resource: string) => this.azureLogin.token(vault, resource, account?.tenantId ?? null);

    return {
      settings,
      server: namespaces.length > 0 ? await this.azureServerOf(vault, { namespaces, env: withoutEmpty(env) }) : null,
      serviceBus: serviceBusOn ? { peeker: new ServiceBusPeeker() } : null,
      mongo: mongoOn ? { reader: this.mongoReader, connectionStrings: new CosmosConnectionStrings(token, settings.subscription) } : null,
    };
  }

  // One process per run (the runner), or the vault's shared one (the MCP server, whose sessions come and go). A start that
  // fails or is slow leaves the agent without Azure tools; its other tools are not held up.
  private async azureServerOf(vault: string, options: AzureMcpStart): Promise<AzureToolServer | null> {
    try {
      const server = this.sharedAzure ? await withinTime(this.sharedAzure.of(vault, options), SHARED_AZURE_WAIT_MS) : await startOrClose(AzureMcpServer.start(options), RUN_AZURE_WAIT_MS);

      if (!server) {
        console.error(`the Azure MCP server of ${vault} is not ready yet: this session has no Azure tools`);
      }

      return server;
    } catch (error) {
      console.error(`the Azure MCP server of ${vault} did not start:`, error instanceof Error ? error.message : "unknown error");

      return null;
    }
  }

  /** Starts each vault's shared Azure server now, in the background, so the first chat doesn't wait for it; a vault whose start fails is logged. */
  warmUpAzure(vaults: string[]): void {
    for (const vault of vaults) {
      void this.azureAccessOf(vault, () => true).catch((error) => console.error(`the Azure MCP server of ${vault} did not start:`, error));
    }
  }

  /** The shared Azure servers end with their host. */
  async closeSharedAzure(): Promise<void> {
    await this.sharedAzure?.closeAll();
  }

  // Without a token DevHub refuses every call, so the tools stay away until the vault has one.
  private async devHubAccessOf(vault: string): Promise<AgentDeps["devHub"]> {
    const settings = await readDevHubSettings(this.db, vault);

    return settings.enabled && settings.token ? { client: new DevHubClient(settings.url, settings.token), url: settings.url, buildUnpushedBranches: settings.buildUnpushedBranches } : null;
  }

  // The host's browser service while the vault's Browser integration is on, with the origins its cases may reach.
  private async browserAccessOf(vault: string): Promise<AgentDeps["browser"]> {
    const settings = await readBrowserSettings(this.db, vault);

    if (!this.env.browser || !settings.enabled) {
      return null;
    }

    const client = this.browserClient ??= new BrowserClient(this.env.browser.url, this.env.browser.token);

    return { client, url: this.env.browser.url, allowedOrigins: settings.allowedOrigins };
  }

  // The vault's Azure DevOps, read only.
  // The host's sandbox service with the vault's part: its image, its package hosts, its own Azure DevOps feeds signed in
  // by its token and its private feeds by theirs (restores only), its package cache, and its build and test commands.
  // The host's sandbox service client: one for the host, shared by the vaults' access and the SQL host check.
  private sandboxClientFor(sandbox: NonNullable<DepsEnv["sandbox"]>): SandboxClient {
    return this.sandboxClient ??= new SandboxClient(sandbox.url, sandbox.token);
  }

  private async sandboxAccessOf(vault: string): Promise<AgentDeps["sandbox"]> {
    if (!this.env.sandbox) {
      return null;
    }

    const ado = await readAdoSettings(this.db, vault);
    const settings = await readSandboxSettings(this.db, vault);
    const privateFeeds = await readPackageFeeds(this.db, vault);
    const feed = ado ? adoFeedCredential(ado.orgUrl, ado.pat) : null;
    const adoHosts = feed && ado ? adoFeedHosts(ado.orgUrl) : [];
    // A private feed's own token comes first: it wins over the Azure DevOps token for a feed both cover.
    const feeds = [...privateFeeds.map(feedCredentialOf), ...(feed ? [feed] : [])];
    const packageHosts = [...new Set([...settings.packageHosts, ...adoHosts, ...privateFeeds.flatMap(feedHostsOf)])];
    const client = this.sandboxClientFor(this.env.sandbox);

    return { client, url: this.env.sandbox.url, feeds, packageHosts, image: settings.image, packageCache: vault, buildCommands: await readBuildCommands(this.db, vault), repoSetups: await readRepoSetups(this.db, vault) };
  }

  private async adoAccessOf(vault: string): Promise<AgentDeps["ado"]> {
    const settings = await readAdoSettings(this.db, vault);

    return isAdoActive(settings) ? { client: new AdoClient({ orgUrl: settings.orgUrl, project: settings.project, team: settings.team, pat: settings.pat }), orgUrl: settings.orgUrl } : null;
  }

  // One SearXNG for the whole PowerLoom, read fresh per run: switched on or re-paced in Settings, it counts from the next run.
  private async webSearchAccess(): Promise<AgentDeps["webSearch"]> {
    const settings = await readWebSearchSettings(this.db);

    return isWebSearchReady(settings) ? { client: this.searchClientFor(settings.url), throttle: this.searchThrottle, settings } : null;
  }

  // Without SearXNG in the install, the address that only its container serves has nobody behind it: search_web says it isn't installed.
  private searchClientFor(url: string): WebSearchClient {
    const isMissing = !this.env.searxngInstalled && url === DEFAULT_SEARXNG_URL;

    return isMissing ? new NotInstalledSearchClient() : new SearxngClient(url);
  }

  // The vault's GitHub token for the GitHub tools, read fresh per run like the clones' sign-in.
  private async gitHubAccessOf(vault: string): Promise<AgentDeps["github"]> {
    const settings = await readGitHubSettings(this.db, vault);

    return isGitHubActive(settings) ? { api: new GitHubApi(settings.token), login: settings.login } : null;
  }

  // Read fresh per run: a folder added or a new sign-in in Settings counts from the next run.
  private async googleDriveAccessOf(vault: string): Promise<AgentDeps["googleDrive"]> {
    const settings = await readGoogleDriveSettings(this.db, vault);

    return isGoogleDriveReady(settings) ? { reader: new GoogleDriveClient(settings), folders: settings.folders } : null;
  }

  private async sqlAccessOf(vault: string): Promise<AgentDeps["sql"]> {
    const settings = await readReadSqlSettings(this.db, vault);
    const connections = settings.connections.filter((connection) => connection.enabled);

    return settings.enabled && connections.length > 0 ? { reader: this.sqlReader, connections } : null;
  }

  // The vault's Local SQL connections that count: switch on, connection on, a name Read SQL does not share.
  private async localSqlAccessOf(vault: string): Promise<AgentDeps["localSql"]> {
    const connections = usableLocalConnections(await readReadSqlSettings(this.db, vault), await readLocalSqlSettings(this.db, vault));

    return connections.length > 0 ? { reader: this.sqlReader, writer: this.sqlWriter, connections } : null;
  }

  // The vault's Local Mongo connections that count: switch on, connection on, a name no Read Azure Mongo account shares.
  private async localMongoAccessOf(vault: string): Promise<AgentDeps["localMongo"]> {
    const connections = usableLocalMongoConnections(await readReadAzureSettings(this.db, vault), await readLocalMongoSettings(this.db, vault));

    return connections.length > 0 ? { reader: this.mongoReader, writer: this.localMongoWriter, seeder: this.localMongoSeeder, gate: this.localMongoGate, connections } : null;
  }

  // Cloning with the vault's ADO and GitHub tokens, read again for every run so a token saved in Settings counts from
  // the next one; the vault's local repos are plain paths under the repos mount and need no token.
  private async repoCacheOf(vault: string): Promise<RepoCache> {
    this.repoAuth.set(vault, await this.repoGitAuthOf(vault));

    const cached = this.repoCaches.get(vault);

    if (cached) {
      return cached;
    }

    const cache = new RepoCache({ root: `${this.env.repoCacheRoot}/${vault}`, gitAuth: () => this.repoAuth.get(vault) ?? [], refreshMinutes: REPO_REFRESH_MINUTES, gitRetry: this.env.gitRetry });

    this.repoCaches.set(vault, cache);

    return cache;
  }

  /** At the runner's start: puts back, in every vault's repo cache, the refs a run's git moved in other branches and that a crash kept
   *  from being put back (ForeignRefGuard), except the branches whose worktree a person holds. Runs that are live here are left alone. */
  async putBackLeftoverRefs(liveRunIds: ReadonlySet<string>): Promise<string[]> {
    const entries = await readdir(this.env.repoCacheRoot, { withFileTypes: true }).catch(() => []);
    const vaults = entries.filter((entry) => entry.isDirectory() && existsSync(join(this.env.repoCacheRoot, entry.name, ".ref-snapshots")));
    const restored: string[][] = [];

    for (const vault of vaults) {
      restored.push(await this.putBackIn(vault.name, liveRunIds));
    }

    return restored.flat();
  }

  /** At the runner's start: the runs whose sandbox had a git dir of its own and that were cut off. A throwaway sandbox of the vault's image, with the run's
   *  worktree and git dir mounted read-only, makes the bundle of the run's branch and the runner takes it as for a run that ended; a run that was already
   *  taken just loses its git dir. Runs that are live here are left alone. Returns what was done, for the log. */
  async importLeftoverRuns(liveRunIds: ReadonlySet<string>): Promise<string[]> {
    const entries = await readdir(this.env.repoCacheRoot, { withFileTypes: true }).catch(() => []);
    const vaults = entries.filter((entry) => entry.isDirectory() && existsSync(join(this.env.repoCacheRoot, entry.name, ".run-records")));
    const done: string[][] = [];

    for (const vault of vaults) {
      done.push(await this.importLeftoversOf(vault.name, liveRunIds));
    }

    return done.flat();
  }

  private async importLeftoversOf(vault: string, liveRunIds: ReadonlySet<string>): Promise<string[]> {
    const cache = await this.repoCacheOf(vault);
    const access = await this.sandboxAccessOf(vault);
    const records = (await cache.runRepoRecords()).filter((record) => !liveRunIds.has(record.runId) && canStillBeTried(record));
    const done: string[] = [];

    for (const record of records) {
      done.push(await importLeftoverRun(cache, access, record));
    }

    return done;
  }

  /** The repo caches of the vaults that have one, to look at the worktrees held in them. */
  async repoCachesOfVaults(): Promise<RepoCache[]> {
    const entries = await readdir(this.env.repoCacheRoot, { withFileTypes: true }).catch(() => []);
    const caches: RepoCache[] = [];

    for (const entry of entries.filter((item) => item.isDirectory() && !item.name.startsWith("."))) {
      caches.push(await this.repoCacheOf(entry.name));
    }

    return caches;
  }

  private async putBackIn(vault: string, liveRunIds: ReadonlySet<string>): Promise<string[]> {
    const cache = await this.repoCacheOf(vault);
    const worktrees = join(this.env.repoCacheRoot, ".worktrees", vault);

    return cache.restoreLeftoverRefs(liveRunIds, (snapshot) => async (branch) => (await cache.heldReason(join(worktrees, snapshot.repo, worktreeFolderName(branch)))) !== null);
  }

  private async repoGitAuthOf(vault: string): Promise<string[]> {
    const github = await readGitHubSettings(this.db, vault);

    return repoGitAuth((await readAdoSettings(this.db, vault))?.pat ?? "", github.enabled ? github.token : "");
  }
}

function withoutEmpty(env: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(env).filter(([, value]) => value.length > 0));
}
