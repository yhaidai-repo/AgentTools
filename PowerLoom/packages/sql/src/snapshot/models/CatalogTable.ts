import type { CatalogColumn } from "./CatalogColumn";

// `name` is `schema.table`; `rows` is the server's own estimate, not a count.
export interface CatalogTable {
  name: string;
  rows: number;
  columns: CatalogColumn[];
}
