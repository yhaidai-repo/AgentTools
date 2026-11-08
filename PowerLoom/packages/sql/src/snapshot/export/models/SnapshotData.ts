import type { ExportedTable } from "./ExportedTable";

export interface SnapshotData {
  tables: ExportedTable[];
  warnings: string[];
}
