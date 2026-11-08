import { buildChecks } from "./buildChecks";
import { buildForeignKeys } from "./buildForeignKeys";
import { buildIndexes } from "./buildIndexes";
import { buildModules } from "./buildModules";
import { buildTables } from "./buildTables";
import { qualifiedName } from "./qualifiedName";
import { textOf } from "./textOf";
import type { SchemaCatalog } from "./models/SchemaCatalog";
import type { SchemaCatalogRows } from "./models/SchemaCatalogRows";
import type { SchemaIndex } from "./models/SchemaIndex";
import type { SchemaTable } from "./models/SchemaTable";
import type { UnsupportedObject } from "./models/UnsupportedObject";

// The catalog queries' rows (see schemaQueries.ts) as a SchemaCatalog. Values may arrive as text, so numbers and flags are
// converted here.
export function buildSchemaCatalog(rows: SchemaCatalogRows): SchemaCatalog {
  const indexes = buildIndexes(rows.indexes);
  const { modules, encrypted } = buildModules(rows.modules);

  return {
    schemas: rows.schemas.map((row) => textOf(row[0])),
    tables: withPrimaryKeys(buildTables(rows.tables, rows.columns), indexes),
    indexes: indexes.filter((index) => !index.primaryKey),
    foreignKeys: buildForeignKeys(rows.foreignKeys),
    checks: buildChecks(rows.checks),
    modules,
    unsupported: [...rows.unsupported.map(unsupportedOf), ...encrypted],
  };
}

function withPrimaryKeys(tables: SchemaTable[], indexes: SchemaIndex[]): SchemaTable[] {
  const keys = new Map(indexes.filter((index) => index.primaryKey).map((index) => [qualifiedName(index.schema, index.table), index]));

  return tables.map((table) => ({ ...table, primaryKey: keys.get(qualifiedName(table.schema, table.name)) ?? null }));
}

function unsupportedOf(row: unknown[]): UnsupportedObject {
  return { kind: textOf(row[0]), name: textOf(row[1]) };
}
