/// <reference path="../connectionStringUrl.d.ts" />
import { isIP } from "node:net";
import type { ProvisionedHost } from "@powerloom/sql";
import { ConnectionString } from "mongodb-connection-string-url";
import type { LocalMongoTarget } from "./models/LocalMongoTarget";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

export const NOT_A_CONNECTION_STRING = "Not a MongoDB connection string: it needs to start with mongodb:// and name a server.";

// Local Mongo reaches only this PC's own MongoDB (user decision 2026-11-18). The host is read by the library the driver
// itself uses to read the string, and the string that comes back is the one to connect with: what is checked is what is
// used, so no spelling can point the driver somewhere else. `mongodb+srv` is refused (its hosts come from DNS), so is a
// string naming more than one server (a replica set's seed list could lead the driver to members elsewhere), and the
// driver is held to the one server (`directConnection=true`) so it never follows a member list. It runs on every use, not
// only when a connection is saved.
export function localMongoTargetOf(connectionString: string, provisioned: readonly ProvisionedHost[] = []): LocalMongoTarget {
  const parsed = parse(connectionString);

  if (!parsed) {
    return { ok: false, message: NOT_A_CONNECTION_STRING };
  }

  if (parsed.isSRV) {
    return { ok: false, message: "Refused: Local Mongo takes a mongodb:// string; mongodb+srv:// finds its servers in DNS, which can't be held to this PC." };
  }

  if (parsed.hosts.length !== 1) {
    return { ok: false, message: "Refused: name one server in a Local Mongo connection string, not a list." };
  }

  const host = hostOf(parsed.hosts[0]);

  if (!isAllowedHost(host, namesOf(provisioned))) {
    return { ok: false, message: notLocalMessage(host) };
  }

  parsed.searchParams.set("directConnection", "true");

  return { ok: true, connectionString: parsed.toString(), host };
}

/** The database a string names, "" when none. Reads the same parse as the host check. */
export function databaseOf(connectionString: string): string {
  return parse(connectionString)?.pathname.replace(/^\//, "") ?? "";
}

/** The `host:port` of a string's one server, for pages to show; null when the string isn't one the check reads. */
export function serverOf(connectionString: string): string | null {
  const hosts = parse(connectionString)?.hosts ?? [];

  return hosts.length === 1 ? hosts[0] : null;
}

function parse(connectionString: string): ConnectionString | null {
  try {
    return new ConnectionString(connectionString.trim());
  } catch {
    return null;
  }
}

// `host:port`, or `[v6]:port`, or a bare host: the host alone, lower case, without brackets.
function hostOf(server: string): string {
  const bracketed = /^\[([^\]]*)\](?::\d+)?$/.exec(server);

  if (bracketed) {
    return bracketed[1].toLowerCase();
  }

  return server.replace(/:\d+$/, "").trim().toLowerCase();
}

// Names only: the record never vouches for an address, so an IP in it is ignored (a loopback address needs no record).
function namesOf(provisioned: readonly ProvisionedHost[]): string[] {
  return provisioned.map((entry) => entry.name.trim().toLowerCase()).filter((entry) => entry !== "" && isIP(entry.replace(/^\[(.*)\]$/, "$1")) === 0);
}

function isAllowedHost(host: string, provisioned: readonly string[]): boolean {
  return LOOPBACK_HOSTS.has(host) || provisioned.includes(host);
}

function notLocalMessage(host: string): string {
  return `Refused: Local Mongo reaches only this PC's own MongoDB (localhost, 127.0.0.1 or ::1, or a container PowerLoom started), and "${host}" isn't one. Nothing was run.`;
}
