import { lookup } from "node:dns/promises";
import sql from "mssql";
import { provisionedSqlHosts } from "./provisionedSqlHosts";
import type { LocalServerTarget } from "./models/LocalServerTarget";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const LOOPBACK_ADDRESS = /^(127\.\d+\.\d+\.\d+|::1)$/;

export const NOT_A_CONNECTION_STRING = "Not a SQL Server connection string: it needs at least a Server (Data Source), and named pipes aren't supported.";

// Local SQL writes only reach this PC's own SQL Server (user decision 2026-11-06). The host is read the way the driver
// reads it (`Server=`, `Data Source=`, `Address=`, a `tcp:` prefix, `,port`, `\instance`, and `.` or `(local)` for
// localhost), and the config that comes back is the one to connect with: what is checked is what is used, so no
// spelling of the string can point the driver somewhere else (the host is passed on without brackets, as checked). It runs
// on every call, not only when a connection is saved.
export function localTargetOf(connectionString: string, provisioned: readonly string[] = provisionedSqlHosts()): LocalServerTarget {
  const parsed = parse(connectionString);

  if (!parsed) {
    return { ok: false, message: NOT_A_CONNECTION_STRING };
  }

  const host = hostOf(parsed.server);

  return isAllowedHost(host, provisioned) ? { ok: true, config: { ...parsed, server: host }, host } : { ok: false, message: notLocalMessage(host) };
}

// `localhost` is a name: refuse it if this PC resolves it to anything but a loopback address. An address literal and a
// provisioned container's host need no lookup.
export async function resolvesToLoopback(host: string, provisioned: readonly string[] = provisionedSqlHosts(), resolve: HostResolver = defaultResolver): Promise<boolean> {
  if (host !== "localhost" || provisioned.includes(host)) {
    return true;
  }

  try {
    const addresses = await resolve(host);

    return addresses.length > 0 && addresses.every((address) => LOOPBACK_ADDRESS.test(address));
  } catch {
    return false;
  }
}

export type HostResolver = (host: string) => Promise<string[]>;

async function defaultResolver(host: string): Promise<string[]> {
  return (await lookup(host, { all: true })).map((entry) => entry.address);
}

function parse(connectionString: string): sql.config | null {
  try {
    const parsed = sql.ConnectionPool.parseConnectionString(connectionString);

    return parsed.server ? parsed : null;
  } catch {
    return null;
  }
}

function hostOf(server: string): string {
  return server.trim().toLowerCase().replace(/^\[(.*)\]$/, "$1");
}

function isAllowedHost(host: string, provisioned: readonly string[]): boolean {
  return LOOPBACK_HOSTS.has(host) || provisioned.map((entry) => entry.toLowerCase()).includes(host);
}

function notLocalMessage(host: string): string {
  return `Refused: Local SQL changes only this PC's own SQL Server (localhost, 127.0.0.1 or ::1, or a container PowerLoom started), and "${host}" isn't one. Nothing was run.`;
}
