// The rows of each catalog query in schemaQueries.ts.
export interface SchemaCatalogRows {
  schemas: unknown[][];
  tables: unknown[][];
  columns: unknown[][];
  indexes: unknown[][];
  foreignKeys: unknown[][];
  checks: unknown[][];
  modules: unknown[][];
  unsupported: unknown[][];
}
