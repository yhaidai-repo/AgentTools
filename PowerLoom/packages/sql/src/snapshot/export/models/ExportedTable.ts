// The rows one table contributes to a snapshot, as a T-SQL script (INSERT batches ending in GO).
export interface ExportedTable {
  table: string;
  rows: number;
  script: string;
}
