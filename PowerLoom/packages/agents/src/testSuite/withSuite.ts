import type { PlannedCase } from "../autotest/models/PlannedCase";
import type { TestReport } from "../autotest/models/TestReport";
import type { SavedSuiteCases } from "./models/SavedSuiteCases";
import type { SuiteRunState } from "./models/SuiteRunState";
import { findSuiteCase } from "./suiteCaseRefs";
import { repoOfCase } from "./suiteRepo";

const NO_REPO = "The run has no repo (no test-suite block, and the task opened none), so its cases were not saved.";

// The report as the commit stores it: its mode, the suite it used, whether every case reached the suite (and why not), what the save changed, and each case
// with its id in the suite. The agent writes none of this; a case that cites a saved one also gets that case's feature and repo.
export function withSuite(report: TestReport, saved: SavedSuiteCases, state: SuiteRunState, build: string): TestReport {
  const cases = report.cases.map((planned, index) => filled(planned, saved.ids[index] ?? null, state));
  const noRepo = state.scope.repos.length === 0 && report.cases.length > 0;

  return {
    ...report,
    mode: state.scope.mode,
    cases,
    suite: { repos: state.scope.repos, features: [...new Set(cases.flatMap((planned) => (planned.feature ? [planned.feature] : [])))], build, remaining: state.batch.remaining, skippedDrafts: state.batch.skippedDrafts },
    suiteSaved: !noRepo && saved.saved,
    suiteProblem: noRepo ? NO_REPO : saved.problem,
    suiteChanges: saved.changes,
  };
}

function filled(planned: PlannedCase, suiteId: string | null, state: SuiteRunState): PlannedCase {
  const repo = repoOfCase(planned.repo, state.scope.repos);
  const cited = repo === null ? null : findSuiteCase(state, repo, planned.ref);

  return { ...planned, suiteId, repo: planned.repo ?? repo, feature: cited?.feature ?? planned.feature ?? null };
}
