import type { SqlConnectionSettings } from "./SqlConnectionSettings";

// A vault's Local SQL (user decision 2026-11-06): agents with the integration switched on may change these SQL Server
// databases, which must be on this PC (loopback) or in a container PowerLoom started, while the vault's switch is on.
// Its own connections, apart from Read SQL's: a Read SQL row is never writable. Saved by PowerLoom's backend; read here.
export interface LocalSqlSettings {
  enabled: boolean;
  connections: SqlConnectionSettings[];
}
