import type { SqlInstance } from "./SqlInstance";

// What publishing a host port did to the container, before the service has waited for SQL Server.
export interface SqlPortChange {
  instance: SqlInstance;
  previousHostPort: number | null;
  /** false = the container had the port already and was left alone. */
  recreated: boolean;
}
