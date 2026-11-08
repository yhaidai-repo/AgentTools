import { buildColumn } from "./buildColumn";
import { flagOf } from "./flagOf";
import { numberOf } from "./numberOf";
import { qualifiedName } from "./qualifiedName";
import { textOf } from "./textOf";
import type { SchemaTable } from "./models/SchemaTable";

// The rows of TABLE_DEFINITIONS_SQL and COLUMN_DEFINITIONS_SQL as tables with their columns, primary keys still empty.
export function buildTables(tableRows: unknown[][], columnRows: unknown[][]): SchemaTable[] {
  const tables = new Map<string, SchemaTable>(tableRows.map((row) => [qualifiedName(textOf(row[0]), textOf(row[1])), tableOf(row)]));

  columnRows.forEach((row) => tables.get(qualifiedName(textOf(row[0]), textOf(row[1])))?.columns.push(buildColumn(row)));

  return [...tables.values()];
}

function tableOf(row: unknown[]): SchemaTable {
  return {
    schema: textOf(row[0]),
    name: textOf(row[1]),
    memoryOptimized: flagOf(row[2]),
    temporalType: numberOf(row[3]),
    columns: [],
    primaryKey: null,
  };
}
