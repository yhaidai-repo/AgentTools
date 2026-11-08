import type { DiscardedTable } from "./models/DiscardedTable";
import type { RowCount } from "./models/RowCount";
import type { SqlLocalOutcome } from "./models/SqlLocalOutcome";
import { succeed } from "./outcomes";
import type { SqlSession } from "./SqlSession";
import { ROW_COUNTS_SQL, exactCountsSql } from "./sqlStatements";

/** The rows of every table of the database, from the engine's own counts. */
export async function rowCountsOf(session: SqlSession, database: string): Promise<SqlLocalOutcome<RowCount[]>> {
  const rows = await session.query(ROW_COUNTS_SQL, database);

  return rows.ok ? succeed(rows.value.map(([table, count]) => ({ table, rows: Number(count) }))) : rows;
}

/** COUNT of each named table: what a load is checked against. */
export async function exactCountsOf(session: SqlSession, database: string, tables: string[]): Promise<SqlLocalOutcome<RowCount[]>> {
  if (tables.length === 0) {
    return succeed([]);
  }

  const rows = await session.query(exactCountsSql(tables), database);

  return rows.ok ? succeed(rows.value.map(([table, count]) => ({ table, rows: Number(count) }))) : rows;
}

/** The tables whose rows differ between two counts, a table in only one of them counting as empty in the other. */
export function discardedBetween(before: RowCount[], after: RowCount[]): DiscardedTable[] {
  const rowsAfter = new Map(after.map((count) => [count.table, count.rows]));
  const rowsBefore = new Map(before.map((count) => [count.table, count.rows]));
  const tables = [...new Set([...rowsBefore.keys(), ...rowsAfter.keys()])].sort();
  const compared = tables.map((table) => ({ table, rowsBefore: rowsBefore.get(table) ?? 0, rowsAfter: rowsAfter.get(table) ?? 0 }));

  return compared.filter((entry) => entry.rowsBefore !== entry.rowsAfter);
}
