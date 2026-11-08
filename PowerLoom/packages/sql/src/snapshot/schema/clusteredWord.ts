import type { SchemaIndex } from "./models/SchemaIndex";

export function clusteredWord(index: SchemaIndex): string {
  return index.type === 1 ? "CLUSTERED" : "NONCLUSTERED";
}
