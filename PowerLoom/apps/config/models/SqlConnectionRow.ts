// A Read SQL connection as the Settings page shows it: the browser never gets the connection string.
export interface SqlConnectionRow {
  name: string;
  server: string;
  database: string;
  enabled: boolean;
  /** Local SQL and Local Mongo only: the server's port on this PC's loopback; null = none published. */
  hostPort?: number | null;
}
