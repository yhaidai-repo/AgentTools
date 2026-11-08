import type { PlanProblem } from "./PlanProblem";
import type { TablePlan } from "./TablePlan";

// The dry run's answer: per table what would be copied, and the problems found. An export may start only when no
// problem is an error.
export interface SnapshotPlan {
  name: string;
  tables: TablePlan[];
  problems: PlanProblem[];
}
