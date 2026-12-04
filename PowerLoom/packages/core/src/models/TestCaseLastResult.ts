import type { TestCaseVerdict } from "./TestCaseVerdict";

// A case's `- Last result:` line: `<verdict> · <date> · <build> · RUN-<n>[ · bug <id>]`.
export interface TestCaseLastResult {
  verdict: TestCaseVerdict;
  /** yyyy-MM-dd */
  date: string;
  /** The build or commit tested. */
  build: string;
  /** As the note writes it: RUN-<n>. */
  runId: string;
  bug: string | null;
}
