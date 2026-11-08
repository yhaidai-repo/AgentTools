// What a restore changed in one table of the replaced database.
export interface DiscardedTable {
  table: string;
  rowsBefore: number;
  rowsAfter: number;
}
