import { matchesAny } from "../tablePatterns";
import { isTextType, literalSql } from "./literalSql";
import { scrubRawSql, scrubTextSql } from "./scrubSql";
import type { CatalogColumn } from "../models/CatalogColumn";
import type { SnapshotManifest } from "../models/SnapshotManifest";

// The expression, run by the source, that gives the INSERT text of one column of one kept row: the real value, or what
// the manifest replaces it with (an emptied foreign key, a scrub rule).
export function exportColumnSql(manifest: SnapshotManifest, table: string, column: CatalogColumn): string {
  const rule = (manifest.scrub ?? []).find((entry) => entry.column.toLowerCase() === `${table}.${column.name}`.toLowerCase());

  if (rule?.mode === "constant") {
    return constantSql(column, rule.value ?? "");
  }

  if (matchesAny(manifest.nullify ?? [], `${table}.${column.name}`) || rule?.mode === "null") {
    return "'NULL'";
  }

  return literalSql(column, `t.[${column.name.replace(/]/g, "]]")}]`);
}

function constantSql(column: CatalogColumn, value: string): string {
  if (isTextType(column)) {
    return scrubTextSql(value);
  }

  return scrubRawSql(value) ?? "'NULL'";
}
