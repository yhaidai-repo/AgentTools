// What a restore threw away in one table of the replaced database.
export interface SqlDiscardedTable {
  table: string;
  rowsBefore: number;
  rowsAfter: number;
}
