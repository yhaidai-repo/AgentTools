import type { SqlTableLoad } from "./SqlTableLoad";

// What loading a snapshot folder into a Local SQL Server did: the row counts per table, schema or data errors (the load
// stopped, no template), warnings from the post-data script, and the template backup a successful load took.
export interface SqlLoadResult {
  database: string;
  tables: SqlTableLoad[];
  mismatches: unknown[];
  errors: unknown[];
  warnings: unknown[];
  templateBackupId: string | null;
}
