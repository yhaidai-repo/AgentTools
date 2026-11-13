import type { SQL } from "drizzle-orm";

// A table whose rows nest by parent_id: the table and its id column, as raw SQL names.
export interface ItemTree {
  table: SQL;
  id: SQL;
}
