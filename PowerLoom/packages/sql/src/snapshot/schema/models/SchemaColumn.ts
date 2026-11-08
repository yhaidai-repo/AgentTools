import type { ColumnDefault } from "./ColumnDefault";
import type { ColumnIdentity } from "./ColumnIdentity";
import type { ComputedColumn } from "./ComputedColumn";

// `typeName` is a system type: a column of a user-defined type carries the type it is based on and names the user-defined
// type in `userDefinedType`. `maxLength` is in bytes and -1 means max. `collation` is set only when it differs from the
// database default.
export interface SchemaColumn {
  name: string;
  typeName: string;
  userDefinedType: string | null;
  maxLength: number;
  precision: number;
  scale: number;
  nullable: boolean;
  identity: ColumnIdentity | null;
  computed: ComputedColumn | null;
  collation: string | null;
  defaultConstraint: ColumnDefault | null;
}
