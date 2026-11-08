import { cteName, keepCtesSql } from "../keepCountSql";
import type { KeepNode } from "../models/KeepNode";

// One query whose rows are the kept rows of `table`, each as `(literal, literal, ...)` in the order of `expressions`
// (one per copied column, see exportColumnSql).
export function exportRowsSql(graph: Map<string, KeepNode>, order: string[], table: string, expressions: string[]): string {
  const row = `N'(' + ${expressions.join(" + ', ' + ")} + ')'`;

  return `${keepCtesSql(graph, order)}\nSELECT ${row} FROM ${cteName(table)} t`;
}
