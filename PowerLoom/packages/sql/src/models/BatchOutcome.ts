import type { SqlRows } from "./SqlRows";

// What one batch of a script returned: the row counts, the result sets (rows capped) and the server's messages.
export interface BatchOutcome {
  rowsAffected: number[];
  resultSets: SqlRows[];
  omittedResultSets: number;
  messages: string[];
}
