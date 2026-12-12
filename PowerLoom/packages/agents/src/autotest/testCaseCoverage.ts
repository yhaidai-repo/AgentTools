import type { AdoTestCase } from "@powerloom/core";

// A complete report names every test case QA saved for the PBI: run by a case, or explained in the analysis.
export function uncitedProblem(saved: AdoTestCase[], cited: Set<number>): string | null {
  const missing = saved.filter((testCase) => !cited.has(testCase.id)).map((testCase) => `TC-${testCase.id}`);

  if (missing.length === 0) {
    return null;
  }

  return `QA test cases missing from the report: ${missing.join(", ")}. Name each in cases (ref or source TC-<id>) or in analysis (why it isn't run), or report partial`;
}
