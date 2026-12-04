export type TestCaseResultFilter = "all" | "pass" | "fail" | "blocked" | "not_run" | "never";

// The Test cases tab's choices: one repo (its catalogue name) or all, one feature or all, the last result, a text search.
export interface TestCaseFilter {
  repo: string;
  feature: string;
  result: TestCaseResultFilter;
  search: string;
}
