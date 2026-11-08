import { createSchemaBatches } from "./createSchemaBatches";
import { moduleBatchesOfTypes } from "./moduleBatchesOfTypes";
import { scriptOf } from "./scriptOf";
import { SESSION_DEFAULTS } from "./sessionDefaults";
import { tableBatch } from "./tableBatch";
import type { SchemaCatalog } from "./models/SchemaCatalog";

// Scalar and multi-statement functions come before the tables because computed columns, defaults and checks may call
// them; SQL Server resolves the objects they read late. Inline table-valued functions are bound like views, so they wait
// for the tables (see postDataScript).
export function preDataScript(catalog: SchemaCatalog): string {
  return scriptOf([
    SESSION_DEFAULTS,
    ...createSchemaBatches(catalog.schemas),
    ...moduleBatchesOfTypes(catalog.modules, ["FN", "TF"]),
    SESSION_DEFAULTS,
    ...catalog.tables.map(tableBatch),
  ]);
}
