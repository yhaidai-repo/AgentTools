import { clusteredWord } from "./clusteredWord";
import { columnDefinition } from "./columnDefinition";
import { keyColumnList } from "./keyColumnList";
import { qualifiedName } from "./qualifiedName";
import { quoteName } from "./quoteName";
import type { SchemaIndex } from "./models/SchemaIndex";
import type { SchemaTable } from "./models/SchemaTable";

// Columns, defaults and the primary key only: foreign keys and other indexes wait for the data (see postDataScript).
export function tableBatch(table: SchemaTable): string {
  const lines = [...table.columns.map(columnDefinition), ...primaryKeyLines(table.primaryKey)];

  return `CREATE TABLE ${qualifiedName(table.schema, table.name)} (\n  ${lines.join(",\n  ")}\n)`;
}

function primaryKeyLines(primaryKey: SchemaIndex | null): string[] {
  if (primaryKey === null) {
    return [];
  }

  return [`CONSTRAINT ${quoteName(primaryKey.name)} PRIMARY KEY ${clusteredWord(primaryKey)} (${keyColumnList(primaryKey)})`];
}
