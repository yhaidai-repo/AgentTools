export interface SqlRestoreRequest {
  /** A backup id, or the word template. */
  backup: string;
  database: string;
  /** Restores under this new name and replaces nothing. */
  asDatabase?: string;
}
