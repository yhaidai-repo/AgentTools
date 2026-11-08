import type { ForeignKeyColumn } from "./ForeignKeyColumn";

// The referential actions are sys.foreign_keys codes: 0 no action, 1 cascade, 2 set null, 3 set default.
export interface SchemaForeignKey {
  name: string;
  schema: string;
  table: string;
  parentSchema: string;
  parentTable: string;
  deleteAction: number;
  updateAction: number;
  disabled: boolean;
  columns: ForeignKeyColumn[];
}
