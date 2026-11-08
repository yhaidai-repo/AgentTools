import type { SqlDiscardedTable } from "./SqlDiscardedTable";

// What a restore or a reset did: the database it restored into, the automatic backup taken first (null when it restored
// under a new name) and what the replaced database lost.
export interface SqlRestoreResult {
  restoredAs: string;
  autoBackupId: string | null;
  discarded: SqlDiscardedTable[];
}
