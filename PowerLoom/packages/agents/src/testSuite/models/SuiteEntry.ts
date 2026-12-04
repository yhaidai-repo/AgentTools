import type { TestCase } from "@powerloom/core";
import type { TestCaseDraftBody } from "./TestCaseDraftBody";
import type { TestCaseResultBody } from "./TestCaseResultBody";

// A planned case ready to save: where it goes, the case, and what running it showed. `saved` is the suite case it names (a CASE ref).
export interface SuiteEntry {
  /** The planned case's position in the report. */
  index: number;
  repo: string;
  saved: TestCase | null;
  draft: TestCaseDraftBody | null;
  result: Omit<TestCaseResultBody, "id" | "identity"> | null;
}
