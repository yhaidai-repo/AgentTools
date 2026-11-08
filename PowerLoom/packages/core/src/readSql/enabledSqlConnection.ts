import type { PowerLoomDb } from "@powerloom/db";
import { usableLocalConnections } from "../localSql/usableLocalConnections";
import type { Outcome } from "../models/Outcome";
import type { SqlConnectionSettings } from "../models/SqlConnectionSettings";
import { readLocalSqlSettings, readReadSqlSettings } from "../settings";

// The gate for a chat's read (user decision 2026-10-16): the vault's Read SQL switch and the connection's own, as
// Settings shows them. A chat is the user, so there is no per-agent grant. The vault's Local SQL connections can be read
// the same way (user decision 2026-11-06), so a chat can look at what an agent changed; nothing here writes.
export async function enabledSqlConnection(db: PowerLoomDb, vault: string, name: string): Promise<Outcome<SqlConnectionSettings>> {
  const read = await readReadSqlSettings(db, vault);
  const local = await readLocalSqlSettings(db, vault);

  if (!read.enabled && !local.enabled) {
    return { ok: false, error: `Read SQL is off for vault ${vault}: switch it on in PowerLoom's Settings.` };
  }

  const readable = read.enabled ? read.connections.filter((connection) => connection.enabled) : [];
  const usable = [...readable, ...usableLocalConnections(read, local)];
  const connection = usable.find((entry) => entry.name === name);

  return connection ? { ok: true, value: connection } : { ok: false, error: `Vault ${vault} has no enabled connection ${name}. Enabled: ${namesOf(usable)}.` };
}

function namesOf(connections: SqlConnectionSettings[]): string {
  return connections.length > 0 ? connections.map((connection) => connection.name).join(", ") : "none";
}
