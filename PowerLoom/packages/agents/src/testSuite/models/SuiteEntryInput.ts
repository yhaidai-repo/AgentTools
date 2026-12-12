import type { SuiteRunState } from "./SuiteRunState";
import type { SuiteSaveContext } from "./SuiteSaveContext";
import type { TestReport } from "@powerloom/core";

// What turning a report's case into a suite entry looks at.
export interface SuiteEntryInput {
  report: TestReport;
  state: SuiteRunState;
  context: SuiteSaveContext;
  regression: boolean;
}
