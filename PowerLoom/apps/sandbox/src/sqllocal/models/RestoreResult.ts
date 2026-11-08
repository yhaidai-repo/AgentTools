import type { DiscardedTable } from "./DiscardedTable";

// What a restore or a reset did: the database it restored into, the automatic backup taken first (null when it
// restored under a new name) and the tables whose rows changed.
export interface RestoreResult {
  restoredAs: string;
  autoBackupId: string | null;
  discarded: DiscardedTable[];
}
