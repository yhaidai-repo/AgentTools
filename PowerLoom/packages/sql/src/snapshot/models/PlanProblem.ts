// An `error` blocks the export; a `warning` is for a person to read.
export interface PlanProblem {
  level: "error" | "warning";
  message: string;
}
