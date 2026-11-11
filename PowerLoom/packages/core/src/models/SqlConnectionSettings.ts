export interface SqlConnectionSettings {
  /** What agents pick the connection by: letters, digits, `_` and `-`. */
  name: string;
  /** Taken from the connection string when it was saved, so pages can show them without the string. */
  server: string;
  database: string;
  /** Stored in the database, never shown again (like the ADO token). */
  connectionString: string;
  enabled: boolean;
  /** Local SQL only: the port on this PC's loopback (127.0.0.1) the server is published on, for programs on the PC at localhost,<port>. A provision of the same name asks for it again. */
  hostPort?: number | null;
}
