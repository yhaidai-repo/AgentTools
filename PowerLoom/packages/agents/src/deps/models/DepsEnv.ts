import type { PcCheckoutsHost } from "../../pcCheckouts/models/PcCheckoutsHost";
import type { GitRetryPolicy } from "@agenttools/runtime";

// What a host (the agent-runner, the MCP server) reads from its environment to build the deps of a vault.
export interface DepsEnv {
  /** VAULTS_DIR: every vault, writable. */
  vaultsRoot: string;
  /** BACKLOG_MOUNT: PowerLoom's backlog vault; each vault's rendered backlog is a folder in it. */
  backlogMount: string;
  /** REPO_CACHE_ROOT: one cache per vault under it. */
  repoCacheRoot: string;
  /** GIT_RETRY_ATTEMPTS and GIT_RETRY_FIRST_DELAY_SECONDS: how the repo caches try a git command that reaches the remote again on a transient network failure. */
  gitRetry: GitRetryPolicy;
  docsExclude: string[];
  /** SKILL_FOLDERS: the folders searched for skills, in order, one of them the user's root. */
  skillFolders: string[];
  /** USER_SKILLS_ROOT: the user's mounted skills root; the folders Settings switches on take its place in that order. */
  userSkillsRoot: string | null;
  powerloomUrl: string;
  /** Where the `az` shim asks for Azure tokens: this host's own /azure/token route. */
  azureTokenUrl: string;
  /** The bearer secret the `az` shim sends to that route: made at each start, and only the Azure MCP servers' env has it. */
  azureTokenSecret: string;
  /** VAULT_CAPTURE_HOME; unset = no vault_capture tool. */
  captureHome: string | undefined;
  /** SANDBOX_URL and SANDBOX_TOKEN; null = no sandbox tools. */
  sandbox: { url: string; token: string } | null;
  /** BROWSER_URL and BROWSER_TOKEN; null = no browser tools. */
  browser: { url: string; token: string } | null;
  /** SEARXNG_URL: set but empty = SearXNG isn't installed, so search_web says so (unless Web search points at another SearXNG). */
  searxngInstalled: boolean;
  /** REPOS_HOST_ROOT (the PC's repos folder), REPOS_MOUNT (default /repos) and GIT_IDENTITY_CONFIG; null while REPOS_HOST_ROOT is not set = no checkout on the PC is read. */
  pcCheckouts: PcCheckoutsHost | null;
  /** POWERLOOM_ACTION_BUILDS (where user actions are built, a volume) and the image's POWERLOOM_DENO_CACHE, which holds the bundler; null while no builds folder is set = no user actions are loaded. */
  actionBuilds: { cacheFolder: string; denoCache?: string } | null;
}
