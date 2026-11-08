import { flagOf } from "./flagOf";
import { numberOf } from "./numberOf";
import { textOf } from "./textOf";
import type { SchemaForeignKey } from "./models/SchemaForeignKey";

// The rows of FOREIGN_KEY_DEFINITIONS_SQL (one per column pair, grouped by the key's object id) as one key each.
export function buildForeignKeys(rows: unknown[][]): SchemaForeignKey[] {
  const keys = new Map<number, SchemaForeignKey>();

  rows.forEach((row) => {
    const id = numberOf(row[0]);
    const key = keys.get(id) ?? foreignKeyOf(row);

    key.columns.push({ child: textOf(row[4]), parent: textOf(row[7]) });
    keys.set(id, key);
  });

  return [...keys.values()];
}

function foreignKeyOf(row: unknown[]): SchemaForeignKey {
  return {
    name: textOf(row[1]),
    schema: textOf(row[2]),
    table: textOf(row[3]),
    parentSchema: textOf(row[5]),
    parentTable: textOf(row[6]),
    deleteAction: numberOf(row[8]),
    updateAction: numberOf(row[9]),
    disabled: flagOf(row[10]),
    columns: [],
  };
}
