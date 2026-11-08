import { clusteredWord } from "./clusteredWord";
import { keyColumnList } from "./keyColumnList";
import { qualifiedName } from "./qualifiedName";
import { quoteName } from "./quoteName";
import type { SchemaIndex } from "./models/SchemaIndex";

export function indexBatch(index: SchemaIndex): string {
  return index.uniqueConstraint ? uniqueConstraintBatch(index) : createIndexBatch(index);
}

function uniqueConstraintBatch(index: SchemaIndex): string {
  return `ALTER TABLE ${qualifiedName(index.schema, index.table)} ADD CONSTRAINT ${quoteName(index.name)} UNIQUE ${clusteredWord(index)} (${keyColumnList(index)})`;
}

function createIndexBatch(index: SchemaIndex): string {
  const unique = index.unique ? "UNIQUE " : "";
  const include = index.includedColumns.length > 0 ? `\nINCLUDE (${index.includedColumns.map(quoteName).join(", ")})` : "";
  const filter = index.filter === null ? "" : `\nWHERE ${index.filter}`;

  return `CREATE ${unique}${clusteredWord(index)} INDEX ${quoteName(index.name)} ON ${qualifiedName(index.schema, index.table)} (${keyColumnList(index)})${include}${filter}`;
}
