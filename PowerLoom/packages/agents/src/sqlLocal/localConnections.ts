import type { LocalSqlSettings, SqlConnectionSettings } from "@powerloom/core";

// The vault's Local SQL connection of that name (names are compared without case, as the backend does).
export function connectionNamed(settings: LocalSqlSettings, name: string): SqlConnectionSettings | undefined {
  return settings.connections.find((connection) => connection.name.toLowerCase() === name.toLowerCase());
}

// Whether the connection's server is that host: its `Server=` value may carry a protocol prefix, a port or an instance.
export function pointsAt(connection: SqlConnectionSettings, host: string): boolean {
  const server = connection.server.trim().toLowerCase().replace(/^tcp:/, "");

  return server.split(/[,\\]/)[0] === host.toLowerCase();
}
