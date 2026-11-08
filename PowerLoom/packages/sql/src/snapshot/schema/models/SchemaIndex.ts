import type { IndexColumn } from "./IndexColumn";

// `type` is sys.indexes.type: 1 clustered, 2 nonclustered, anything else (xml, spatial, columnstore, hash) is not generated.
export interface SchemaIndex {
  schema: string;
  table: string;
  name: string;
  type: number;
  unique: boolean;
  primaryKey: boolean;
  uniqueConstraint: boolean;
  disabled: boolean;
  partitioned: boolean;
  filter: string | null;
  keyColumns: IndexColumn[];
  includedColumns: string[];
}
