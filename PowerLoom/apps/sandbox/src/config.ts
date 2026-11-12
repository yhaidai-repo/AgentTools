import { ownerPrefix } from "@powerloom/sandbox";
import { checkRestoreFitsClient } from "./http/requestTimeouts";
import type { SandboxConfig } from "./models/SandboxConfig";
import type { SqlLocalConfig } from "./sqllocal/models/SqlLocalConfig";

const DEFAULT_SQL_LOCAL_IMAGE = "mcr.microsoft.com/mssql/server:2022-latest";
const MIN_HOST_PORT = 1024;
const MAX_HOST_PORT = 65535;
const DEFAULT_HOST_PORT_FIRST = 14330;
const DEFAULT_HOST_PORT_LAST = 14429;

export function configFromEnv(): SandboxConfig {
  const config = readConfig();

  checkRestoreFitsClient(config);

  return config;
}

/** The Local SQL module's settings: its image, the network it joins (the service's own by default) and its memory limit (the default: provisioning callers pass the one in Settings → Data access → Local SQL) and the loopback ports a new container publishes one of. */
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

/** The loopback ports a new container may publish: SQL_LOCAL_PORT_FIRST to SQL_LOCAL_PORT_LAST, each 1024 to 65535 and first not after last. A range that isn't one stops the service at start rather than failing every provision. */
export function hostPortRange(env: NodeJS.ProcessEnv): Pick<SqlLocalConfig, "hostPortFirst" | "hostPortLast"> {
  const hostPortFirst = Number(env.SQL_LOCAL_PORT_FIRST || DEFAULT_HOST_PORT_FIRST);
  const hostPortLast = Number(env.SQL_LOCAL_PORT_LAST || DEFAULT_HOST_PORT_LAST);
  const isPort = (port: number) => Number.isInteger(port) && port >= MIN_HOST_PORT && port <= MAX_HOST_PORT;

  if (!isPort(hostPortFirst) || !isPort(hostPortLast) || hostPortFirst > hostPortLast) {
    throw new Error(`SQL_LOCAL_PORT_FIRST (${env.SQL_LOCAL_PORT_FIRST || DEFAULT_HOST_PORT_FIRST}) and SQL_LOCAL_PORT_LAST (${env.SQL_LOCAL_PORT_LAST || DEFAULT_HOST_PORT_LAST}) must be whole numbers from ${MIN_HOST_PORT} to ${MAX_HOST_PORT}, the first not after the last`);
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

function number(name: string, fallback: number): number {
  const value = Number(process.env[name]);

  return Number.isFinite(value) && value > 0 ? value : fallback;
}
