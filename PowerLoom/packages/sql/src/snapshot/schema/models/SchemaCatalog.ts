import type { SchemaCheck } from "./SchemaCheck";
import type { SchemaForeignKey } from "./SchemaForeignKey";
import type { SchemaIndex } from "./SchemaIndex";
import type { SchemaModule } from "./SchemaModule";
import type { SchemaTable } from "./SchemaTable";
import type { UnsupportedObject } from "./UnsupportedObject";

// `indexes` holds every index and unique constraint except the primary keys, which sit on their table.
export interface SchemaCatalog {
  schemas: string[];
  tables: SchemaTable[];
  indexes: SchemaIndex[];
  foreignKeys: SchemaForeignKey[];
  checks: SchemaCheck[];
  modules: SchemaModule[];
  unsupported: UnsupportedObject[];
}
