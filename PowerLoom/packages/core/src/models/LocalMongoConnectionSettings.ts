export interface LocalMongoConnectionSettings {
  /** What agents pick the connection by: letters, digits, `_` and `-`. */
  name: string;
  /** Taken from the connection string when it was saved (`host:port`), so pages can show it without the string. */
  server: string;
  /** The database the connection opens by default. */
  database: string;
  /** Stored in the database, never shown again (like the ADO token). */
  connectionString: string;
  enabled: boolean;
  /** The port on this PC's loopback (127.0.0.1) a managed server is published on, for programs on the PC at localhost:<port>. */
  hostPort?: number | null;
}
