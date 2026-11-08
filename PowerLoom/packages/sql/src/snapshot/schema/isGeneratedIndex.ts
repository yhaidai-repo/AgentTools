import type { SchemaIndex } from "./models/SchemaIndex";

// Only clustered and nonclustered rowstore indexes are recreated; xml, spatial, columnstore and hash ones are warnings.
export function isGeneratedIndex(index: SchemaIndex): boolean {
  return (index.type === 1 || index.type === 2) && index.keyColumns.length > 0;
}
