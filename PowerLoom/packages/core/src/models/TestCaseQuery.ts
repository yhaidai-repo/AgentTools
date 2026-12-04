import type { TestCaseStatus } from "./TestCaseStatus";

// What the readers narrow cases by; every part optional.
export interface TestCaseQuery {
  /** Only these statuses; every status when left out. */
  statuses?: TestCaseStatus[];
  /** The last result's verdict, or never for a case that has none. */
  lastResult?: "pass" | "fail" | "blocked" | "not_run" | "never";
  /** Only these cases: CASE-nnn, or the number alone. */
  ids?: string[];
  /** Words (case ignored) that title, criterion, source or feature must contain. */
  search?: string;
}
