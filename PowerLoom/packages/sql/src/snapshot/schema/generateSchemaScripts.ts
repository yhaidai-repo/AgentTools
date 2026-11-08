import { loadSchemaCatalog } from "./loadSchemaCatalog";
import { postDataScript } from "./postDataScript";
import { preDataScript } from "./preDataScript";
import { schemaWarnings } from "./schemaWarnings";
import type { SchemaScripts } from "./models/SchemaScripts";
import type { SqlRunner } from "../models/SqlRunner";

// Reads a database's schema through `run` (read-only queries) and writes the T-SQL that recreates it in two scripts: the
// tables first, so data can be loaded in any order, then everything that needs the data in place or the tables to exist.
export async function generateSchemaScripts(run: SqlRunner): Promise<SchemaScripts> {
  const catalog = await loadSchemaCatalog(run);

  return { preData: preDataScript(catalog), postData: postDataScript(catalog), warnings: schemaWarnings(catalog) };
}
