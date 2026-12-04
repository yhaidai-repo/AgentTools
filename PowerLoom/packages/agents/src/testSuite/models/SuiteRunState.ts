import type { TestCaseFile, TestCaseRepoKey } from "@powerloom/core";
import type { PreviousReport } from "../../autotest/models/PreviousReport";
import type { RegressionBatch } from "./RegressionBatch";
import type { SuiteScope } from "./SuiteScope";

// What the writer read of the suite when the run started: shared with the report tool (which checks a case against it) and read again by the commit.
export interface SuiteRunState {
  /** False until the writer has read the suite. */
  loaded: boolean;
  scope: SuiteScope;
  /** The folder key of each repo of the scope. */
  keys: TestCaseRepoKey[];
  /** Every feature note of the scope's repos, read once; each case's `version` is the `basedOn` of a change. */
  files: TestCaseFile[];
  /** Block notes that exist in the vault. */
  notesFound: string[];
  /** The task's latest report, which a regression continues. */
  previous: PreviousReport | null;
  batch: RegressionBatch;
}
