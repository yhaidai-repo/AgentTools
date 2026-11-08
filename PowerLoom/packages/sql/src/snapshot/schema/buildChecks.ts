import { flagOf } from "./flagOf";
import { textOf } from "./textOf";
import type { SchemaCheck } from "./models/SchemaCheck";

export function buildChecks(rows: unknown[][]): SchemaCheck[] {
  return rows.map((row) => ({
    schema: textOf(row[0]),
    table: textOf(row[1]),
    name: textOf(row[2]),
    definition: textOf(row[3]),
    disabled: flagOf(row[4]),
  }));
}
