import type { TestReport } from "../../autotest/models/TestReport";
import type { SuiteRunState } from "./SuiteRunState";
import type { SuiteSaveContext } from "./SuiteSaveContext";

// What turning a report's case into a suite entry looks at.
export interface SuiteEntryInput {
  report: TestReport;
  state: SuiteRunState;
  context: SuiteSaveContext;
  regression: boolean;
}
