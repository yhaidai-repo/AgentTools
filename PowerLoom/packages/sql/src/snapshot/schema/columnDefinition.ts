import { columnTypeSql } from "./columnTypeSql";
import { quoteName } from "./quoteName";
import type { SchemaColumn } from "./models/SchemaColumn";

export function columnDefinition(column: SchemaColumn): string {
  if (column.computed) {
    return computedColumnDefinition(column);
  }

  return [
    quoteName(column.name),
    columnTypeSql(column),
    column.collation ? `COLLATE ${column.collation}` : "",
    column.identity ? `IDENTITY(${column.identity.seed}, ${column.identity.increment})` : "",
    column.nullable ? "NULL" : "NOT NULL",
    column.defaultConstraint ? `CONSTRAINT ${quoteName(column.defaultConstraint.constraint)} DEFAULT ${column.defaultConstraint.definition}` : "",
  ].filter((part) => part !== "").join(" ");
}

function computedColumnDefinition(column: SchemaColumn): string {
  const persisted = column.computed?.persisted ? " PERSISTED" : "";

  return `${quoteName(column.name)} AS ${column.computed?.expression}${persisted}`;
}
