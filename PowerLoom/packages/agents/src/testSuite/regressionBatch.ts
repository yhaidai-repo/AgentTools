import type { TestCaseFile } from "@powerloom/core";
import type { PreviousReport } from "../autotest/models/PreviousReport";
import type { RegressionBatch } from "./models/RegressionBatch";
import type { SuiteScope } from "./models/SuiteScope";
import { suiteIdOf } from "./suiteCaseRefs";

// The Active cases of the scope's features (none named: every feature of the repo) that one run replays: those with no result in the task's previous
// report, the first `max` in the notes' order. A Draft is never replayed (nobody approved it yet) and a Retired case is no longer a case. A previous
// report of a regression that finished starts nothing: the task is replayed again from its first case.
export function regressionBatch(files: TestCaseFile[], scope: SuiteScope, previous: PreviousReport | null, max: number): RegressionBatch {
  const wanted = scope.features.map((feature) => feature.toLowerCase());
  const cases = files.filter((file) => wanted.length === 0 || wanted.includes(file.feature.toLowerCase())).flatMap((file) => file.cases);
  const done = casesWithResults(previous);
  const toReplay = cases.filter((testCase) => testCase.status === "Active" && !done.has(suiteIdOf(testCase)));

  return { cases: toReplay.slice(0, max), remaining: Math.max(0, toReplay.length - max), skippedDrafts: cases.filter((testCase) => testCase.status === "Draft").length };
}

// The suite ids a regression's earlier batches already ran: their cases that have a result in the report.
function casesWithResults(previous: PreviousReport | null): Set<string> {
  const report = previous?.report;

  if (report?.mode !== "regression" || (report.suite?.remaining ?? 0) === 0) {
    return new Set();
  }

  const ran = report.cases.filter((planned) => planned.suiteId && report.results.some((result) => result.case === planned.title));

  return new Set(ran.map((planned) => planned.suiteId!));
}

/** The files with only the batch's cases, the notes that have none dropped. */
export function batchFiles(files: TestCaseFile[], batch: RegressionBatch): TestCaseFile[] {
  const ids = new Set(batch.cases.map(suiteIdOf));
  const narrowed = files.map((file) => ({ ...file, cases: file.cases.filter((testCase) => ids.has(suiteIdOf(testCase))) }));

  return narrowed.filter((file) => file.cases.length > 0);
}
