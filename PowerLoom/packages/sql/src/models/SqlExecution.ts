import type { SqlRows } from "./SqlRows";

// What a script did, as the agent is told. `dryRun` = it ran, and everything was rolled back. `rowsAffected` is the
// server's row count of each statement that has one, in execution order; the result sets are capped like a query's.
export interface SqlExecution {
  dryRun: boolean;
  batches: number;
  rowsAffected: number[];
  resultSets: SqlRows[];
  /** Result sets after the ones returned. */
  omittedResultSets: number;
  /** PRINT output and low-severity messages from the server. */
  messages: string[];
}
