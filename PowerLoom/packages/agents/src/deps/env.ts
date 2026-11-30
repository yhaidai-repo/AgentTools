import { randomBytes } from "node:crypto";
import { DEFAULT_GIT_RETRY_ATTEMPTS, DEFAULT_GIT_RETRY_FIRST_DELAY_MS, type GitRetryPolicy } from "@agenttools/runtime";
import type { DepsEnv } from "./models/DepsEnv";

export function requireEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} is not set`);
  }

  return value;
}

export function docsExclude(): string[] {
  return (process.env.DOCS_EXCLUDE ?? "").split(",").map((folder) => folder.trim()).filter(Boolean);
}

// Skills: PowerLoom's own (in the image) first, then the user's mounted skills folder.
export function skillFolders(): string[] {
  return (process.env.SKILL_FOLDERS ?? "").split(":").filter(Boolean);
}

// Git auth for a vault's repo cache: its ADO token as a Basic header, passed per git command and never stored.
export function adoAuthHeader(pat: string): string | undefined {
  return pat ? `Authorization: Basic ${Buffer.from(`:${pat}`).toString("base64")}` : undefined;
}

const GITHUB_GIT = "http.https://github.com/.extraHeader";

// A vault's git sign-in (user decision 2026-10-25: GitHub repos next to Azure DevOps ones): the ADO token for every
// host, as before, and the GitHub token for github.com only. Git adds up the headers of every matching setting; the
// empty GitHub value first drops the ADO one there, so GitHub never sees the ADO token. Passed per command, never stored.
export function repoGitAuth(adoPat: string, githubToken: string): string[] {
  const ado = adoAuthHeader(adoPat);
  const github = githubToken ? [`${GITHUB_GIT}=`, `${GITHUB_GIT}=Authorization: Basic ${Buffer.from(`x-access-token:${githubToken}`).toString("base64")}`] : [];

  return [...(ado ? [`http.extraHeader=${ado}`] : []), ...github];
}

// The deps' environment as the compose services set it; the host names its own token route.
export function depsEnvFromProcess(azureTokenUrl: string): DepsEnv {
  return {
    vaultsRoot: requireEnv("VAULTS_DIR"),
    backlogMount: requireEnv("BACKLOG_MOUNT"),
    repoCacheRoot: requireEnv("REPO_CACHE_ROOT"),
    gitRetry: gitRetryFromEnv(),
    docsExclude: docsExclude(),
    skillFolders: skillFolders(),
    userSkillsRoot: process.env.USER_SKILLS_ROOT?.trim() || null,
    powerloomUrl: requireEnv("POWERLOOM_URL").replace(/\/+$/, ""),
    azureTokenUrl,
    azureTokenSecret: randomBytes(32).toString("hex"),
    captureHome: process.env.VAULT_CAPTURE_HOME,
    sandbox: sandboxEnv(),
    browser: serviceEnv("BROWSER_URL", "BROWSER_TOKEN"),
    searxngInstalled: searxngInstalled(),
    pcCheckouts: pcCheckoutsEnv(),
    actionBuilds: actionBuildsEnv(),
  };
}

function actionBuildsEnv(): DepsEnv["actionBuilds"] {
  const cacheFolder = process.env.POWERLOOM_ACTION_BUILDS?.trim();
  const denoCache = process.env.POWERLOOM_DENO_CACHE?.trim();

  return cacheFolder ? { cacheFolder, ...(denoCache ? { denoCache } : {}) } : null;
}

// The repos folder as the PC names it and where this container mounts it read-only; Read PC checkouts reads nothing without it.
function pcCheckoutsEnv(): DepsEnv["pcCheckouts"] {
  const hostRoot = process.env.REPOS_HOST_ROOT?.trim();

  return hostRoot ? { folder: { hostRoot, mount: process.env.REPOS_MOUNT?.trim() || "/repos" }, userGitConfig: process.env.GIT_IDENTITY_CONFIG?.trim() || null } : null;
}

const MAX_GIT_RETRY_ATTEMPTS = 6;
const MAX_GIT_RETRY_FIRST_DELAY_SECONDS = 60;
// All waits of one command's retries together stay well inside the shortest task agent's run timeout (15 minutes).
const MAX_GIT_RETRY_TOTAL_WAIT_SECONDS = 300;

// KI-028: Azure DevOps drops a TLS handshake now and then. An unset, non-whole or out-of-range variable keeps the runtime's
// default; tries whose waits would add up to more than the cap are dropped.
export function gitRetryFromEnv(): GitRetryPolicy {
  const attempts = wholeNumberUpTo("GIT_RETRY_ATTEMPTS", MAX_GIT_RETRY_ATTEMPTS) ?? DEFAULT_GIT_RETRY_ATTEMPTS;
  const firstDelaySeconds = wholeNumberUpTo("GIT_RETRY_FIRST_DELAY_SECONDS", MAX_GIT_RETRY_FIRST_DELAY_SECONDS) ?? DEFAULT_GIT_RETRY_FIRST_DELAY_MS / 1000;

  return { attempts: attemptsWithinTotalWait(attempts, firstDelaySeconds), firstDelayMs: firstDelaySeconds * 1000 };
}

function wholeNumberUpTo(name: string, max: number): number | undefined {
  const value = Number(process.env[name]);

  return Number.isInteger(value) && value >= 1 && value <= max ? value : undefined;
}

// Each wait is twice the one before, so `attempts` tries wait firstDelay × (2^(attempts − 1) − 1) in all.
function attemptsWithinTotalWait(attempts: number, firstDelaySeconds: number): number {
  let allowed = attempts;

  while (allowed > 1 && firstDelaySeconds * (2 ** (allowed - 1) - 1) > MAX_GIT_RETRY_TOTAL_WAIT_SECONDS) {
    allowed -= 1;
  }

  return allowed;
}

// SEARXNG_URL set but empty is how the install says SearXNG isn't installed; unset (a host that never passed it) means it is.
export function searxngInstalled(): boolean {
  const url = process.env.SEARXNG_URL;

  return url === undefined || url.trim().length > 0;
}

// The sandbox service is the host's, not a vault's: both variables set, or no sandbox tools.
function sandboxEnv(): DepsEnv["sandbox"] {
  return serviceEnv("SANDBOX_URL", "SANDBOX_TOKEN");
}

// A compose service of the host reached with a token (the sandbox, the browser): both variables set, or none.
function serviceEnv(urlName: string, tokenName: string): { url: string; token: string } | null {
  const url = process.env[urlName]?.trim().replace(/\/+$/, "");
  const token = process.env[tokenName]?.trim();

  return url && token ? { url, token } : null;
}
