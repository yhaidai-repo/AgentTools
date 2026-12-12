import type { AdoTestCase } from "./AdoTestCase";
import type { CaseResult } from "./CaseResult";
import type { PlannedCase } from "./PlannedCase";
import type { SuiteChange } from "./SuiteChange";
import type { TestFinding } from "./TestFinding";
import type { TestReportSuite } from "./TestReportSuite";

export type TestReportStatus = "complete" | "partial" | "not_found" | "blocked";

// The Autotest agent's output for one task: the analysis of the acceptance criteria against the test cases, the plan
// and (from stage 3) the services and verdicts. Each successful run writes the next version.
export interface TestReport {
  goal: string;
  status: TestReportStatus;
  summary: string;
  analysis: TestFinding[];
  cases: PlannedCase[];
  /** The services the test needs on the stack, each with why. */
  services: { name: string; why: string }[];
  /** What running the cases showed; empty while nothing ran. */
  results: CaseResult[];
  /** Azure DevOps test cases to update by hand, one line each (the agent never writes ADO). */
  adoEdits: string[];
  nextReason: string;
  /** The PBI's Azure DevOps test cases saved when the report was written; absent when it has none. */
  adoTestCases?: AdoTestCase[];
  /** build plans and saves cases; regression replays saved ones. Absent in a report written before the suite (build). Filled by the commit. */
  mode?: "build" | "regression";
  suite?: TestReportSuite | null;
  /** Whether every case and result reached the repo's suite; false with the reason in suiteProblem. Filled by the commit. */
  suiteSaved?: boolean;
  suiteProblem?: string | null;
  suiteChanges?: SuiteChange[];
}
