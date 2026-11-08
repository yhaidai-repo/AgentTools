import type { RowCount } from "./RowCount";

// The part of a snapshot folder's snapshot.json a load needs: the rows each table should hold.
export interface SnapshotInfo {
  tables: RowCount[];
}
