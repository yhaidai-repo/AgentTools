import type { AdoAccess } from "./AdoAccess";
import type { ConfluenceAccess } from "./ConfluenceAccess";
import type { PowerLoomDb } from "@powerloom/db";
import type { AgentConfigStore } from "@agenttools/config";
import type { RepoCache, RuntimeRegistry } from "@agenttools/runtime";
import type { PriceBook, UsageStore } from "@agenttools/usage";
import type { SessionSlots } from "../agentSessions/models/SessionSlots";
import type { SessionRunStops } from "../agentSessions/SessionRunStops";
import type { DataAccessLog } from "../DataAccessLog";
import type { OutsideAccessServices } from "./OutsideAccessServices";
import type { DocUsageLog } from "../DocUsageLog";
import type { CaptureRules } from "./CaptureRules";
import type { DocsVault } from "./DocsVault";
import type { LocalMongoAccess } from "./LocalMongoAccess";
import type { LocalSqlAccess } from "./LocalSqlAccess";
import type { RegisterEntry } from "./RegisterEntry";
import type { AzureAccess } from "./AzureAccess";
import type { BrowserAccess } from "./BrowserAccess";
import type { DevHubAccess } from "./DevHubAccess";
import type { ProviderConnections } from "../providerConnections";
import type { DevHubLeases } from "../devHubLease";
import type { SqlAccess } from "./SqlAccess";
import type { VaultsAccess } from "./VaultsAccess";
import type { GitHubAccess } from "../github/models/GitHubAccess";
import type { GoogleDriveAccess } from "../googleDrive/models/GoogleDriveAccess";
import type { PinnedSource } from "../sandbox/models/PinnedSource";
import type { RunBuildLog } from "../sandbox/models/RunBuildLog";
import type { RunShellRouteSlot } from "../sandbox/models/RunShellRouteSlot";
import type { RunSandboxHandle } from "../sandbox/RunSandboxHandle";
import type { RunWorktreeSlot } from "../sandbox/models/RunWorktreeSlot";
import type { SandboxAccess } from "../sandbox/models/SandboxAccess";
import type { WebSearchAccess } from "../webSearch/models/WebSearchAccess";
import type { PcCheckoutsHost } from "../pcCheckouts/models/PcCheckoutsHost";
import type { WorktreeLeases } from "../WorktreeLeases";
import type { VaultActionRegistry } from "../userActions/VaultActionRegistry";

export interface AgentDeps {
  db: PowerLoomDb;
  config: AgentConfigStore;
  runtimes: RuntimeRegistry;
  /** Settings → AI providers: whether an agent's provider is connected; sets the run's login before it starts. */
  connections: ProviderConnections;
  usageStore: UsageStore;
  prices: PriceBook;
  /** The run's vault (the task's PBI's, or the task's own): its docs root. */
  docsRoot: string;
  /** Folders inside the docs root hidden from agents. */
  docsExclude: string[];
  /** The run's vault's rendered backlog: agents read the PBI note from it. */
  vaultRoot: string;
  /** Folders searched for skills, first match wins; read per use, so a change in Settings applies to the next run. */
  skillFolders: () => Promise<string[]>;
  repoCache: RepoCache;
  /** VaultCapture rules; null when the module is not available (then agents get no vault_capture tool). */
  captureRules: CaptureRules | null;
  /** The vaults' user actions, loaded when a chat session opens (no run uses them yet); null or absent where the host builds none. */
  userActions?: VaultActionRegistry | null;
  repoCacheRoot: string;
  /** The PC's repos folder, read-only, for Read PC checkouts (REPOS_HOST_ROOT and its mount); null or absent where it isn't set: no checkout on the PC is read. */
  pcCheckouts?: PcCheckoutsHost | null;
  /** The runner's leases on the branches' worktrees: a snapshot of a worktree's uncommitted edits is taken under one. Absent in a chat session: no worktree's edits are read. */
  worktreeLeases?: WorktreeLeases;
  /** The run's vault, writable, for the tech-writer; null where PowerLoom may not write it. */
  docsVault: DocsVault | null;
  /** The run's vault's folder name: findings and the Vault page's note writes are about it. */
  docsVaultName: string;
  /** Every vault under the vaults root, writable; null where it isn't mounted. */
  vaults: VaultsAccess | null;
  /** A project's register records (VaultCapture `register`); null where the module isn't available. */
  listRegister: ((project: string, kind: "questions" | "issues" | "facts") => Promise<RegisterEntry[]>) | null;
  /** The run's vault's Confluence account for agents with the integration on; no client while the vault's Confluence is off or incomplete. */
  confluence: ConfluenceAccess;
  /** Every tool call goes here (user decision 2026-10-13: traceable). */
  accessLog: DataAccessLog;
  /** The outside-read tools' wrapper: the same log, plus a human task for a denied call. */
  outside: OutsideAccessServices;
  /** The run's vault's Read SQL connections for agents with the integration on; null while the vault's Read SQL is off. */
  sql: SqlAccess | null;
  /** The run's vault's Local SQL connections (the only SQL a tool may write to) for agents with the integration on; null while the vault's Local SQL is off or has none usable. */
  localSql: LocalSqlAccess | null;
  /** The vault's Local Mongo connections that count, with their reader and host gate; null while none does. */
  localMongo: LocalMongoAccess | null;
  /** The run's vault's GitHub API with its token (GitHub (read) and (write)); null while its GitHub isn't connected. */
  github: GitHubAccess | null;
  /** The run's vault's Google Drive (its sign-in and chosen folders); null while it is off, signed out or has no folder. */
  googleDrive: GoogleDriveAccess | null;
  /** The run's vault's Read Azure (switches per kind, resources, the readers); null where no kind is on. */
  azure: AzureAccess | null;
  /** PowerLoom's API (POWERLOOM_URL): the one place an agent's commit may write through, e.g. a bug it found. */
  powerloomUrl: string;
  /** The run's vault's DevHub (DevHub on the host) for agents with the integration on; null while the vault's DevHub is off. */
  devHub: DevHubAccess | null;
  /** PowerLoom's browser service (BROWSER_URL, BROWSER_TOKEN) with the vault's origins; null where it isn't set or the vault's Browser integration is off. */
  browser: BrowserAccess | null;
  /** The runner's leases on the DevHubs, one run per DevHub at a time; absent in a chat session (DevHub's owner check alone). */
  devHubLeases?: DevHubLeases;
  /** The host's sandbox service (SANDBOX_URL, SANDBOX_TOKEN) for agents with the integration on; null where it isn't set. */
  sandbox: SandboxAccess | null;
  /** The run's worktree, set by the runner when the run has a workspace; the sandbox copies that repo from it and sandbox_sync recopies it. */
  runWorktree?: RunWorktreeSlot;
  /** The commit of a branch only the runner has that a run without a worktree for its repo works on: the sandbox copies that commit instead of the default branch. */
  runPinnedSource?: PinnedSource;
  /** Where the run's sandbox tools leave the route of its worktree shell's builds and tests, for the runner to give the run. */
  runShellRoute?: RunShellRouteSlot;
  /** The run's one sandbox, shared by its shell host and its sandbox tools (opened on first use); the runner makes it per run. Absent: the sandbox tools make their own. */
  runSandbox?: RunSandboxHandle;
  /** The builds and tests the run's sandbox ran, which write_implementation records with the build. */
  runBuildLog?: RunBuildLog;
  /** PowerLoom's own web search (search_web) while Configuration → Agents → Web search is on; null otherwise. */
  webSearch: WebSearchAccess | null;
  /** The vault's Azure DevOps while its integration is on (the ADO tools). */
  ado: AdoAccess | null;
  /** The docs vault's usage log (VaultUsage) agents' doc reads go to; null where the vault isn't writable. */
  docUsageLog: DocUsageLog | null;
  /** The runner's parallel run slots, lent to an agent session (a worker's short sub-run) while the caller waits; absent in a chat session: no agent session tools. */
  agentSessionSlots?: SessionSlots;
  /** The runner's register of the agent session workers working now, so a person can cancel one alone; absent where nobody can. */
  agentSessionStops?: SessionRunStops;
  /** The runner's Stop for this run (the run page's Stop); aborted, the agent ends at once and the run keeps what it has. */
  stop?: AbortSignal;
}
