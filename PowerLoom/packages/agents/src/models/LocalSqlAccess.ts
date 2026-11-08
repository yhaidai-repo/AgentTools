import type { SqlConnectionSettings } from "@powerloom/core";
import type { SqlReader, SqlWriter } from "@powerloom/sql";

// The run's vault's Local SQL: its usable connections (the vault's switch on, the connection's own on, a name Read SQL
// doesn't share) with the reader for inspecting them and the writer for changing them.
export interface LocalSqlAccess {
  reader: SqlReader;
  writer: SqlWriter;
  connections: SqlConnectionSettings[];
}
