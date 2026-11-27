import { z } from "zod";
import type { SqlGrantedConnection } from "../models/SqlGrantedConnection";

// A session's connection input: only the names it was granted, each said with what it reaches.
export function grantedConnectionInput(connections: SqlGrantedConnection[]) {
  const names = connections.map((connection) => connection.name) as [string, ...string[]];

  return z.enum(names).describe(`The server to read: ${connections.map(connectionLabel).join("; ")}`);
}

function connectionLabel(connection: SqlGrantedConnection): string {
  const kind = connection.isLocal ? "Local SQL, writable with sql_execute" : "Read SQL";

  return `${connection.name} (${kind}; server ${connection.server}, its own database ${connection.database || "the login's default"}; other databases via sql_databases)`;
}
