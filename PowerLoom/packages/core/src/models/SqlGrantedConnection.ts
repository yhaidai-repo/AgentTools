// A connection as a granted session names it; its connection string stays with the grant.
export interface SqlGrantedConnection {
  name: string;
  server: string;
  database: string;
  /** A Local SQL connection, which sql_execute can change. */
  isLocal: boolean;
}
