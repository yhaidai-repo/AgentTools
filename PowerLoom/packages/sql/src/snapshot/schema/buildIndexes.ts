import { flagOf } from "./flagOf";
import { numberOf } from "./numberOf";
import { optionalTextOf } from "./optionalTextOf";
import { textOf } from "./textOf";
import type { SchemaIndex } from "./models/SchemaIndex";

// The rows of INDEX_DEFINITIONS_SQL (one per index column, key columns first) as one SchemaIndex per index.
export function buildIndexes(rows: unknown[][]): SchemaIndex[] {
  const indexes = new Map<string, SchemaIndex>();

  rows.forEach((row) => {
    const key = JSON.stringify([textOf(row[0]), textOf(row[1]), textOf(row[2])]);
    const index = indexes.get(key) ?? indexOf(row);

    addColumn(index, row);
    indexes.set(key, index);
  });

  return [...indexes.values()];
}

function indexOf(row: unknown[]): SchemaIndex {
  return {
    schema: textOf(row[0]),
    table: textOf(row[1]),
    name: textOf(row[2]),
    type: numberOf(row[3]),
    unique: flagOf(row[4]),
    primaryKey: flagOf(row[5]),
    uniqueConstraint: flagOf(row[6]),
    disabled: flagOf(row[7]),
    filter: optionalTextOf(row[8]),
    partitioned: textOf(row[9]).trim() === "PS",
    keyColumns: [],
    includedColumns: [],
  };
}

// A row without a column name is an index without index_columns rows. A column that is neither included nor has a key
// ordinal is a partitioning or columnstore column and belongs to neither list.
function addColumn(index: SchemaIndex, row: unknown[]): void {
  if (row[10] === null || row[10] === undefined) {
    return;
  }

  if (flagOf(row[13])) {
    index.includedColumns.push(textOf(row[10]));

    return;
  }

  if (numberOf(row[11]) > 0) {
    index.keyColumns.push({ name: textOf(row[10]), descending: flagOf(row[12]) });
  }
}
