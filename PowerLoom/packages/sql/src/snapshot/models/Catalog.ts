import type { CatalogTable } from "./CatalogTable";
import type { ForeignKey } from "./ForeignKey";

export interface Catalog {
  tables: CatalogTable[];
  foreignKeys: ForeignKey[];
}
