import type { CatalogColumn } from "../models/CatalogColumn";

const NUMBER_TYPES = new Set(["bit", "tinyint", "smallint", "int", "bigint", "decimal", "numeric"]);
const TEXT_TYPES = new Set(["char", "varchar", "nchar", "nvarchar", "text", "ntext", "xml"]);
const ISO_TYPES = new Set(["date", "time", "datetime", "smalldatetime", "datetime2"]);
const BINARY_TYPES = new Set(["binary", "varbinary", "image"]);
const NOT_INSERTABLE = new Set(["timestamp", "sql_variant", "hierarchyid", "geography", "geometry"]);

export function isCopyable(column: CatalogColumn): boolean {
  return !column.computed && column.type !== "timestamp";
}

export function isUnsupportedType(column: CatalogColumn): boolean {
  return NOT_INSERTABLE.has(column.type);
}

export function isTextType(column: CatalogColumn): boolean {
  return TEXT_TYPES.has(column.type);
}

// A T-SQL expression, for the source database to run, whose value is the text of `column`'s value as a T-SQL literal
// (`NULL`, `42`, `N'it''s'`, `'2026-11-06T10:00:00'`, `0x0A`). The source builds the literals so that every type keeps
// its exact value, and the snapshot's rows travel as ready-made INSERT text.
export function literalSql(column: CatalogColumn, source: string): string {
  return `CASE WHEN ${source} IS NULL THEN 'NULL' ELSE ${valueLiteral(column, source)} END`;
}

function valueLiteral(column: CatalogColumn, source: string): string {
  if (NUMBER_TYPES.has(column.type)) {
    return `CAST(${source} AS varchar(64))`;
  }

  if (TEXT_TYPES.has(column.type)) {
    return `'N''' + REPLACE(CAST(${source} AS nvarchar(max)), '''', '''''') + ''''`;
  }

  return otherLiteral(column.type, source);
}

function otherLiteral(type: string, source: string): string {
  if (ISO_TYPES.has(type)) {
    return `'''' + CONVERT(varchar(40), ${source}, 126) + ''''`;
  }

  if (type === "datetimeoffset") {
    return `'''' + CONVERT(varchar(40), ${source}, 127) + ''''`;
  }

  if (type === "uniqueidentifier") {
    return `'''' + CAST(${source} AS varchar(36)) + ''''`;
  }

  if (type === "money" || type === "smallmoney") {
    return `CONVERT(varchar(40), ${source}, 2)`;
  }

  if (type === "float" || type === "real") {
    return `CONVERT(varchar(50), ${source}, 3)`;
  }

  return BINARY_TYPES.has(type) ? `CONVERT(varchar(max), CAST(${source} AS varbinary(max)), 1)` : `'NULL'`;
}
