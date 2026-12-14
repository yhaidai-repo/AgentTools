import { lookup } from "node:dns/promises";
import type sql from "mssql";
import { isIP } from "node:net";
import { loadMssql } from "./loadMssql";
import type { LocalServerTarget } from "./models/LocalServerTarget";
import type { ProvisionedHost } from "./models/ProvisionedHost";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const LOOPBACK_ADDRESS = /^(127\.\d+\.\d+\.\d+|::1)$/;

export const NOT_A_CONNECTION_STRING = "Not a SQL Server connection string: it needs at least a Server (Data Source), and named pipes aren't supported.";

// Local SQL writes only reach this PC's own SQL Server (user decision 2026-11-06). The host is read the way the driver
// reads it (`Server=`, `Data Source=`, `Address=`, a `tcp:` prefix, `,port`, `\instance`, and `.` or `(local)` for
// localhost), and the config that comes back is the one to connect with: what is checked is what is used, so no
// spelling of the string can point the driver somewhere else (the host is passed on without brackets, as checked). It runs
// on every call, not only when a connection is saved.
export async function localTargetOf(connectionString: string, provisioned: readonly ProvisionedHost[] = []): Promise<LocalServerTarget> {
  const parsed = await parse(connectionString);

  if (!parsed) {
    return { ok: false, message: NOT_A_CONNECTION_STRING };
  }

  const host = hostOf(parsed.server);

  return isAllowedHost(host, namesOf(provisioned)) ? { ok: true, config: { ...parsed, server: host }, host } : { ok: false, message: notLocalMessage(host) };
}

// `localhost` is a name: refuse it if this PC resolves it to anything but a loopback address. A provisioned container's name
// is held to its record: it must resolve to exactly the address the record gives it, so a name that Docker's DNS doesn't
// answer (and that LLMNR, NetBIOS or a search domain might) never reaches a spoofer. An address literal needs no lookup.
export async function resolvesToLoopback(host: string, provisioned: readonly ProvisionedHost[] = [], resolve: HostResolver = defaultResolver): Promise<boolean> {
  const own = provisioned.find((entry) => entry.name.trim().toLowerCase() === host);

  if (own) {
    return resolvesTo(host, [own.address.trim()], resolve);
  }

  return host !== "localhost" || resolvesTo(host, undefined, resolve);
}

// Every address the name resolves to must be one of `expected`, or loopback when none is given, and there must be one.
async function resolvesTo(host: string, expected: string[] | undefined, resolve: HostResolver): Promise<boolean> {
  try {
    const addresses = await resolve(host);

    return addresses.length > 0 && addresses.every((address) => (expected ? expected.includes(address) : LOOPBACK_ADDRESS.test(address)));
  } catch {
    return false;
  }
}

export type HostResolver = (host: string) => Promise<string[]>;

async function defaultResolver(host: string): Promise<string[]> {
  return (await lookup(host, { all: true })).map((entry) => entry.address);
}

async function parse(connectionString: string): Promise<sql.config | null> {
  const driver = await loadMssql();

  try {
    const parsed = driver.ConnectionPool.parseConnectionString(connectionString);

    return parsed.server ? parsed : null;
  } catch {
    return null;
  }
}

function hostOf(server: string): string {
  return server.trim().toLowerCase().replace(/^\[(.*)\]$/, "$1");
}

// Names only: the record never vouches for an address, so an IP in it is ignored (a loopback address needs no record).
function namesOf(provisioned: readonly ProvisionedHost[]): string[] {
  return provisioned.map((entry) => entry.name.trim().toLowerCase()).filter((entry) => entry !== "" && isIP(entry.replace(/^\[(.*)\]$/, "$1")) === 0);
}

function isAllowedHost(host: string, provisioned: readonly string[]): boolean {
  return LOOPBACK_HOSTS.has(host) || provisioned.includes(host);
}

function notLocalMessage(host: string): string {
  return `Refused: Local SQL changes only this PC's own SQL Server (localhost, 127.0.0.1 or ::1, or a container PowerLoom started), and "${host}" isn't one. Nothing was run.`;
}
