import type { TestCaseOrigin, TestCaseStatus, TestCaseVerdict } from "@powerloom/core";

// One test case of a repo's feature note as the Test cases tab lists it.
export interface TestCaseRow {
  /** Unique across repos: the repo's catalogue name and the id (ids repeat across repos). */
  key: string;
  id: string;
  /** The repo's catalogue name. */
  repo: string;
  feature: string;
  /** The note's path in the vault. */
  path: string;
  title: string;
  status: TestCaseStatus;
  origin: TestCaseOrigin;
  criterion: string;
  source: string;
  /** "" when the case needs no data. */
  data: string;
  steps: string[];
  expected: string;
  verdict: TestCaseVerdict | null;
  /** The last result without its verdict: date, build and run; "" when the case never ran. */
  resultDetail: string;
  /** What the status line says about the last change or the retirement; "" when it has none. */
  history: string;
}
