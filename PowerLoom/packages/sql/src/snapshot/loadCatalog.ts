import { buildCatalog } from "./buildCatalog";
import { COLUMNS_SQL, FOREIGN_KEYS_SQL, TABLES_SQL } from "./catalogQueries";
import type { Catalog } from "./models/Catalog";
import type { SqlRunner } from "./models/SqlRunner";

export async function loadCatalog(run: SqlRunner): Promise<Catalog> {
  const tables = await run(TABLES_SQL);
  const columns = await run(COLUMNS_SQL);
  const foreignKeys = await run(FOREIGN_KEYS_SQL);

  return buildCatalog(tables, columns, foreignKeys);
}
