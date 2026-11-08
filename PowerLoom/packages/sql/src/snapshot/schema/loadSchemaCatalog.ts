import { buildSchemaCatalog } from "./buildSchemaCatalog";
import {
  CHECK_DEFINITIONS_SQL,
  COLUMN_DEFINITIONS_SQL,
  FOREIGN_KEY_DEFINITIONS_SQL,
  INDEX_DEFINITIONS_SQL,
  MODULE_DEFINITIONS_SQL,
  SCHEMA_NAMES_SQL,
  TABLE_DEFINITIONS_SQL,
  UNSUPPORTED_OBJECTS_SQL,
} from "./schemaQueries";
import type { SchemaCatalog } from "./models/SchemaCatalog";
import type { SqlRunner } from "../models/SqlRunner";

export async function loadSchemaCatalog(run: SqlRunner): Promise<SchemaCatalog> {
  return buildSchemaCatalog({
    schemas: await run(SCHEMA_NAMES_SQL),
    tables: await run(TABLE_DEFINITIONS_SQL),
    columns: await run(COLUMN_DEFINITIONS_SQL),
    indexes: await run(INDEX_DEFINITIONS_SQL),
    foreignKeys: await run(FOREIGN_KEY_DEFINITIONS_SQL),
    checks: await run(CHECK_DEFINITIONS_SQL),
    modules: await run(MODULE_DEFINITIONS_SQL),
    unsupported: await run(UNSUPPORTED_OBJECTS_SQL),
  });
}
