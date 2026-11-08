import type { ScrubRule } from "./ScrubRule";
import type { SnapshotInclude } from "./SnapshotInclude";

// What a snapshot of one database contains. Every table has its full schema in the snapshot; rows only for tables an
// include matches (and an exclude does not). Rows whose foreign key points at a row that is not kept are left out,
// except for the `nullify` columns (`schema.table.column` patterns), which are emptied instead.
export interface SnapshotManifest {
  name: string;
  source: { connection: string; database?: string };
  include: SnapshotInclude[];
  exclude?: string[];
  nullify?: string[];
  scrub?: ScrubRule[];
}
