import type { LocalSqlSettings } from "../models/LocalSqlSettings";
import type { ReadSqlSettings } from "../models/ReadSqlSettings";
import type { SqlConnectionSettings } from "../models/SqlConnectionSettings";

// The vault's Local SQL connections an agent or a command may use: the vault's switch on, the connection's own on,
// and a name Read SQL doesn't use. A name in both would let a tool call mean either server; the backend refuses to
// save one, and a pair that got there anyway is unusable on the Local SQL side, so it can't be written to.
export function usableLocalConnections(read: ReadSqlSettings, local: LocalSqlSettings): SqlConnectionSettings[] {
  if (!local.enabled) {
    return [];
  }

  const readNames = new Set(read.connections.map((connection) => connection.name.toLowerCase()));

  return local.connections.filter((connection) => connection.enabled && !readNames.has(connection.name.toLowerCase()));
}
