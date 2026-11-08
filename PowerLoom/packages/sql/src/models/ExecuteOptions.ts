export interface ExecuteOptions {
  /** Another database of the connection's server than the connection string's. */
  database?: string;
  /** Run everything, report it, then roll it back. */
  dryRun?: boolean;
}
