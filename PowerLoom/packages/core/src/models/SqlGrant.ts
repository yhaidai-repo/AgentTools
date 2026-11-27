import type { SqlRowsText } from "@powerloom/sql";
import type { GrantedSqlRead } from "./GrantedSqlRead";
import type { Outcome } from "./Outcome";
import type { SqlGrantedConnection } from "./SqlGrantedConnection";

// The SQL a session was granted: its connections, and the one way to read them, which logs the call and asks a person
// for the access a server refused.
export interface SqlGrant {
  connections: SqlGrantedConnection[];
  read(read: GrantedSqlRead): Promise<Outcome<Pick<SqlRowsText, "text">>>;
}
