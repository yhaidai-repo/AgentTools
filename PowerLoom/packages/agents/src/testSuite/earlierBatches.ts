import type { TestReport } from "../autotest/models/TestReport";
import type { SuiteRunState } from "./models/SuiteRunState";

// A regression's report is the whole regression so far: the batches an earlier run of the task replayed (their cases, results and findings) stay in it, so
// the next run, which reads only the latest report, knows what is done. The earlier run's `Last result` lines are saved already; only this run's batch is sent.
export function withEarlierBatches(report: TestReport, state: SuiteRunState): TestReport {
  const earlier = state.previous?.report;

  if (state.scope.mode !== "regression" || earlier?.mode !== "regression" || (earlier.suite?.remaining ?? 0) === 0) {
    return report;
  }

  const replayed = new Set(report.cases.map((planned) => planned.suiteId).filter(Boolean));
  const keptCases = earlier.cases.filter((planned) => !planned.suiteId || !replayed.has(planned.suiteId));
  const keptTitles = new Set(keptCases.map((planned) => planned.title));

  return {
    ...report,
    analysis: [...earlier.analysis, ...report.analysis],
    cases: [...keptCases, ...report.cases],
    results: [...earlier.results.filter((result) => keptTitles.has(result.case)), ...report.results],
    suite: report.suite ? { ...report.suite, features: [...new Set([...(earlier.suite?.features ?? []), ...report.suite.features])] } : report.suite,
  };
}

// Whether the batch got further: a case passed or failed. Another batch follows while cases remain.
export function regressionHasMore(report: TestReport, state: SuiteRunState): boolean {
  return state.scope.mode === "regression" && state.batch.remaining > 0 && report.results.some((result) => result.verdict === "pass" || result.verdict === "fail");
}
