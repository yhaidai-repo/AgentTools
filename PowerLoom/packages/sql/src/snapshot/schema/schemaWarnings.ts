import { isGeneratedIndex } from "./isGeneratedIndex";
import { qualifiedName } from "./qualifiedName";
import type { SchemaCatalog } from "./models/SchemaCatalog";
import type { SchemaIndex } from "./models/SchemaIndex";
import type { SchemaTable } from "./models/SchemaTable";
import type { UnsupportedObject } from "./models/UnsupportedObject";

const INDEX_TYPES: Record<number, string> = { 3: "xml", 4: "spatial", 5: "clustered columnstore", 6: "nonclustered columnstore", 7: "hash" };

// Everything the scripts leave out or change, so nothing disappears silently.
export function schemaWarnings(catalog: SchemaCatalog): string[] {
  const primaryKeys = catalog.tables.flatMap((table) => (table.primaryKey ? [table.primaryKey] : []));

  return [
    ...catalog.unsupported.map(unsupportedWarning),
    ...catalog.tables.flatMap(tableWarnings),
    ...[...primaryKeys, ...catalog.indexes].flatMap(indexWarnings),
  ];
}

function unsupportedWarning(object: UnsupportedObject): string {
  return `${object.kind} ${object.name} was not generated.`;
}

function tableWarnings(table: SchemaTable): string[] {
  const name = qualifiedName(table.schema, table.name);
  const warnings = table.columns.filter((column) => column.userDefinedType !== null)
    .map((column) => `Column ${name}.[${column.name}] has the user-defined type ${column.userDefinedType}; it was created with the base type ${column.typeName}.`);

  if (table.memoryOptimized) {
    warnings.push(`Table ${name} is memory-optimized in the source; it was created as an ordinary table.`);
  }

  if (table.temporalType !== 0) {
    warnings.push(`Table ${name} is ${table.temporalType === 2 ? "system-versioned" : "a temporal history table"} in the source; it was created as an ordinary table without versioning.`);
  }

  return warnings;
}

function indexWarnings(index: SchemaIndex): string[] {
  const name = `${index.name} on ${qualifiedName(index.schema, index.table)}`;
  const warnings: string[] = [];

  if (!isGeneratedIndex(index)) {
    warnings.push(`${INDEX_TYPES[index.type] ?? `type ${index.type}`} index ${name} was not generated.`);

    return warnings;
  }

  if (index.partitioned) {
    warnings.push(`Index ${name} is partitioned in the source; it was created unpartitioned.`);
  }

  if (index.disabled) {
    warnings.push(`Index ${name} is disabled in the source; it was created enabled.`);
  }

  return warnings;
}
