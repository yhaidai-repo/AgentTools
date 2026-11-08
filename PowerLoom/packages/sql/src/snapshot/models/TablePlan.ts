import type { TableRule } from "./TableRule";

// What the snapshot does with one table. `keptRows` is a real count of the rows the snapshot would copy, absent for a
// table without rows in the snapshot.
export interface TablePlan {
  table: string;
  rule: TableRule;
  sourceRows: number;
  keptRows?: number;
  scrubbed: string[];
}
