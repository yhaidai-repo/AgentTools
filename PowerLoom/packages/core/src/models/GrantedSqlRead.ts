import type { SqlAnswer, SqlReader } from "@powerloom/sql";

// One SQL read of a granted connection: the database when it isn't the connection's own, the tool and the request as the
// data access log keeps them, and the reader call to make.
export interface GrantedSqlRead {
  connection: string;
  database?: string;
  tool: string;
  request: string;
  read: (reader: SqlReader, connectionString: string) => Promise<SqlAnswer>;
}
