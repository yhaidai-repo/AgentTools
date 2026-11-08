import { quoteName } from "./quoteName";
import type { SchemaIndex } from "./models/SchemaIndex";

export function keyColumnList(index: SchemaIndex): string {
  return index.keyColumns.map((column) => `${quoteName(column.name)} ${column.descending ? "DESC" : "ASC"}`).join(", ");
}
