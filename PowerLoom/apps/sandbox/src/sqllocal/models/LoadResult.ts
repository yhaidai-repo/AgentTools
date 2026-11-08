import type { TableLoad } from "./TableLoad";

// What loading a snapshot folder did. `errors` (schema or data) stop the load and leave no template; `warnings` are the
// post-data script's errors; `mismatches` are the tables whose loaded rows differ from snapshot.json.
export interface LoadResult {
  database: string;
  tables: TableLoad[];
  mismatches: TableLoad[];
  errors: string[];
  warnings: string[];
  templateBackupId: string | null;
}
