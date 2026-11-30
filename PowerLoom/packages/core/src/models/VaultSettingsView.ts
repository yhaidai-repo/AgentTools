import type { RepoArea } from "./RepoArea";
import type { RepoCheck } from "./RepoCheck";
import type { BrowserSettings } from "./BrowserSettings";
import type { CleanupSettings } from "./CleanupSettings";
import type { ConfluenceView } from "./ConfluenceView";
import type { FactSettings } from "./FactSettings";
import type { ImportSettings } from "./ImportSettings";
import type { ImportSourceActivity } from "./ImportSourceActivity";
import type { OperationsView } from "./OperationsView";
import type { PullRequestSettings } from "./PullRequestSettings";
import type { SandboxSettingsView } from "./SandboxSettingsView";
import type { SensitiveType } from "./SensitiveType";
import type { SyncSettings } from "./SyncSettings";
import type { WorkHours } from "./WorkHours";

// A vault's Settings as a chat may read them (open decision MCPQ-007: reads only): every switch and choice, never a
// secret (no ADO token, connection string, DevHub token or sign-in cache), only whether one is saved.
export interface VaultSettingsView {
  vault: string;
  features: { adoSync: boolean; mailSync: boolean; pullRequests: boolean } | null;
  ado: { enabled: boolean; configured: boolean; orgUrl: string; project: string; team: string; user: string; hasToken: boolean };
  sync: SyncSettings;
  imports: { settings: ImportSettings; sources: ImportSourceActivity[] };
  pullRequests: PullRequestSettings;
  repos: { id: string; name: string; kind: string; enabled: boolean; defaultBranch: string | null; build: string | null; test: string | null; restore: string | null; siblings: string[]; areas: RepoArea[]; checks: RepoCheck[] }[];
  sandbox: SandboxSettingsView;
  browser: BrowserSettings;
  /** The default days until a fact is re-checked (fact_saveSettings); null while none is saved. */
  facts: FactSettings;
  /** The vault's working time (workHours_saveSettings); the default hours in this PC's zone while none is saved. */
  workHours: WorkHours;
  sensitive: { globalTypes: SensitiveType[]; additionalTypes: SensitiveType[] };
  readSql: { enabled: boolean; connections: { name: string; server: string; database: string; enabled: boolean }[] };
  localSql: { enabled: boolean; connections: { name: string; server: string; database: string; enabled: boolean; hostPort?: number | null }[] };
  localMongo: { enabled: boolean; connections: { name: string; server: string; database: string; enabled: boolean; hostPort?: number | null }[] };
  readAzure: { enabledKinds: Record<string, boolean | undefined>; subscription: string; signedInAs: string | null; resources: { name: string; kind: string; display: string; enabled: boolean }[] };
  devHub: { enabled: boolean; url: string; hasToken: boolean; buildUnpushedBranches: boolean };
  github: { enabled: boolean; owner: string; login: string; hasToken: boolean };
  googleDrive: { enabled: boolean; account: string; folders: { id: string; name: string }[] };
  /** Never the token: only whether one applies; `usesFallback` while the vault saved nothing of its own and the old PowerLoom-wide account applies. */
  confluence: ConfluenceView;
  cleanup: CleanupSettings;
  /** Not the vault's: one value for the whole PowerLoom (parallel runs, log retention, Local SQL memory, MCP idle minutes). */
  operations: OperationsView;
}
