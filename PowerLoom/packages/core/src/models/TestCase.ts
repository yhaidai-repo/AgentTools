import type { TestCaseLastResult } from "./TestCaseLastResult";
import type { TestCaseOrigin } from "./TestCaseOrigin";
import type { TestCaseRetirement } from "./TestCaseRetirement";
import type { TestCaseStatus } from "./TestCaseStatus";

// One record of a test cases note (`test-cases/<folder>/<feature>.md`), as the API writes it.
export interface TestCase {
  /** CASE-nnn, as the note writes it. */
  id: string;
  /** The number in the id. */
  number: number;
  /** The repo's test-case folder key, the name the note uses for its repo. */
  repo: string;
  feature: string;
  /** The note's path in the vault. */
  path: string;
  title: string;
  status: TestCaseStatus;
  origin: TestCaseOrigin;
  createdOn: string | null;
  /** The last `Updated: <date> (<reason>)` on the status line. */
  updatedOn: string | null;
  updateReason: string | null;
  criterion: string;
  source: string;
  /** "" when the record says `Data: none`. */
  data: string;
  steps: string[];
  expected: string;
  lastResult: TestCaseLastResult | null;
  retirement: TestCaseRetirement | null;
  /** The run's identity marker (12 hex), null when the case has none. */
  identity: string | null;
  /** The case's version, the `basedOn` of a run's change: 12 hex of the record without its machine-owned lines. */
  version: string;
  /** The record as written, heading included. */
  text: string;
}
