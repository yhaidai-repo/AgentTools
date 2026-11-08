import type { SchemaColumn } from "./SchemaColumn";
import type { SchemaIndex } from "./SchemaIndex";

// `temporalType` is sys.tables.temporal_type: 0 none, 1 history table, 2 system-versioned.
export interface SchemaTable {
  schema: string;
  name: string;
  memoryOptimized: boolean;
  temporalType: number;
  columns: SchemaColumn[];
  primaryKey: SchemaIndex | null;
}
