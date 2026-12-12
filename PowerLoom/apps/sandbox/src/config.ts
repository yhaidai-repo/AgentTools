import { ownerPrefix } from "@powerloom/sandbox";
import { checkRestoreFitsClient } from "./http/requestTimeouts";
import type { SandboxConfig } from "./models/SandboxConfig";
import type { MongoLocalConfig } from "./mongolocal/models/MongoLocalConfig";
import type { SqlLocalConfig } from "./sqllocal/models/SqlLocalConfig";

const DEFAULT_SQL_LOCAL_IMAGE = "mcr.microsoft.com/mssql/server:2022-latest";
const MIN_HOST_PORT = 1024;
const MAX_HOST_PORT = 65535;
const DEFAULT_HOST_PORT_FIRST = 14330;
const DEFAULT_HOST_PORT_LAST = 14429;
const DEFAULT_MONGO_IMAGE = "mongo:7";
const DEFAULT_MONGO_PORT_FIRST = 27100;
const DEFAULT_MONGO_PORT_LAST = 27199;

export function configFromEnv(): SandboxConfig {
  const config = readConfig();

  checkRestoreFitsClient(config);

  return config;
}

/** The Local SQL module's settings: its image, the network it joins (the service's own by default) and its memory limit (the default: provisioning callers pass the one in Configuration → Data → Local SQL) and the loopback ports a new container publishes one of. */
export function sqlLocalConfigFromEnv(token: string): SqlLocalConfig {
  return {
    token,
    image: process.env.SQL_LOCAL_IMAGE || DEFAULT_SQL_LOCAL_IMAGE,
    network: process.env.SQL_LOCAL_NETWORK || null,
    memoryMb: number("SQL_LOCAL_MEMORY_MB", 4096),
    ownerPrefix: ownerPrefix(),
    ...hostPortRange(process.env),
  };
}

/** The loopback ports a new SQL container may publish: SQL_LOCAL_PORT_FIRST to SQL_LOCAL_PORT_LAST (see portRange). */
export function hostPortRange(env: NodeJS.ProcessEnv): Pick<SqlLocalConfig, "hostPortFirst" | "hostPortLast"> {
  return portRange(env, "SQL_LOCAL_PORT", DEFAULT_HOST_PORT_FIRST, DEFAULT_HOST_PORT_LAST);
}

/** The Local Mongo module's settings: its image (a version that runs a replica set with transactions), the network it joins, its memory limit and the loopback ports a new container publishes one of. */
export function mongoLocalConfigFromEnv(token: string, env: NodeJS.ProcessEnv = process.env): MongoLocalConfig {
  return {
    token,
    image: env.MONGO_LOCAL_IMAGE || DEFAULT_MONGO_IMAGE,
    network: env.MONGO_LOCAL_NETWORK || null,
    memoryMb: number("MONGO_LOCAL_MEMORY_MB", 1024, env),
    ownerPrefix: ownerPrefix(),
    ...portRange(env, "MONGO_LOCAL_PORT", DEFAULT_MONGO_PORT_FIRST, DEFAULT_MONGO_PORT_LAST),
  };
}

// <prefix>_FIRST to <prefix>_LAST, each 1024 to 65535 and first not after last. A range that isn't one stops the service at start rather than failing every provision.
function portRange(env: NodeJS.ProcessEnv, prefix: string, defaultFirst: number, defaultLast: number): { hostPortFirst: number; hostPortLast: number } {
  const first = env[`${prefix}_FIRST`] || defaultFirst;
  const last = env[`${prefix}_LAST`] || defaultLast;
  const hostPortFirst = Number(first);
  const hostPortLast = Number(last);
  const isPort = (port: number) => Number.isInteger(port) && port >= MIN_HOST_PORT && port <= MAX_HOST_PORT;

  if (!isPort(hostPortFirst) || !isPort(hostPortLast) || hostPortFirst > hostPortLast) {
    throw new Error(`${prefix}_FIRST (${first}) and ${prefix}_LAST (${last}) must be whole numbers from ${MIN_HOST_PORT} to ${MAX_HOST_PORT}, the first not after the last`);
  }

  return { hostPortFirst, hostPortLast };
}

function readConfig(): SandboxConfig {
  const docker = new URL((process.env.DOCKER_HOST ?? "tcp://docker-proxy:2375").replace(/^tcp:/, "http:"));

  return {
    token: required("SANDBOX_TOKEN"),
    port: number("SANDBOX_PORT", 3300),
    dockerHost: docker.hostname,
    dockerPort: Number(docker.port || 2375),
    runtime: process.env.SANDBOX_RUNTIME || null,
    cpus: number("SANDBOX_CPUS", 4),
    memoryMb: number("SANDBOX_MEMORY_MB", 8192),
    pidsLimit: number("SANDBOX_PIDS", 1024),
    diskMb: number("SANDBOX_DISK_MB", 20480),
    tmpMb: number("SANDBOX_TMP_MB", 1024),
    maxCommandMs: number("SANDBOX_MAX_COMMAND_MS", 600_000),
    maxSessions: number("SANDBOX_MAX_SESSIONS", 8),
    egressNetwork: process.env.SANDBOX_EGRESS_NETWORK || null,
    proxyUrl: process.env.SANDBOX_PROXY_URL || "http://sandbox-egress:3128",
    restoreTimeoutMs: number("SANDBOX_RESTORE_TIMEOUT_MS", 15 * 60_000),
    proxySecret: process.env.SANDBOX_PROXY_SECRET || null,
    imageCatalogPath: process.env.SANDBOX_IMAGES || null,
    ownerPrefix: ownerPrefix(),
    worktreeVolume: process.env.SANDBOX_WORKTREE_VOLUME || null,
    worktreeRoot: (process.env.SANDBOX_WORKTREE_ROOT || "/repo-cache").replace(/\/+$/, ""),
    packageCacheMaxGb: number("SANDBOX_PACKAGE_CACHE_MAX_GB", 20),
    packageCacheIdleDays: number("SANDBOX_PACKAGE_CACHE_IDLE_DAYS", 60),
    composeProject: process.env.COMPOSE_PROJECT_NAME || null,
  };
}

function required(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} is not set`);
  }

  return value;
}

function number(name: string, fallback: number, env: NodeJS.ProcessEnv = process.env): number {
  const value = Number(env[name]);

  return Number.isFinite(value) && value > 0 ? value : fallback;
}
