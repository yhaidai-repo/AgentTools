import type { SuiteReportInput } from "./models/SuiteReportInput";
import type { SuiteRunState } from "./models/SuiteRunState";
import { findSuiteCase, isCaseRef } from "./suiteCaseRefs";
import { repoOfCase } from "./suiteRepo";
import { textChanged } from "./suiteCaseText";

type PlannedInput = SuiteReportInput["cases"][number];

const TITLE_MAX = 200;
const FIELD_MAX = 2_000;
const STEPS_MAX = 30;

// What a build run's cases must say for the suite to keep them (the API refuses a case that lacks it, after the run is over, so the agent is told now):
// the repo (when the run has several), the feature and the source of a new case, and the reason for a change of a saved case. A run with no repo saves nothing and is asked for nothing.
export function suiteReportProblems(input: SuiteReportInput, state: SuiteRunState): string[] {
  if (state.scope.repos.length === 0) {
    return [];
  }

  return input.cases.flatMap((planned) => caseProblems(planned, state));
}

function caseProblems(planned: PlannedInput, state: SuiteRunState): string[] {
  const label = `case "${planned.title}"`;
  const repo = repoOfCase(planned.repo, state.scope.repos);

  if (repo === null) {
    return [`${label} needs repo: one of ${state.scope.repos.join(", ")}`];
  }

  return isCaseRef(planned.ref) ? savedCaseProblems(planned, state, repo, label) : newCaseProblems(planned, label);
}

function newCaseProblems(planned: PlannedInput, label: string): string[] {
  const missing = [planned.feature ? null : "feature", planned.source?.trim() ? null : "source"].filter((name) => name !== null);

  return [...(missing.length > 0 ? [`${label} needs ${missing.join(" and ")} to be kept in the suite`] : []), ...sizeProblems(planned, label)];
}

function savedCaseProblems(planned: PlannedInput, state: SuiteRunState, repo: string, label: string): string[] {
  const saved = findSuiteCase(state, repo, planned.ref);

  if (saved === null) {
    return [`${label}: ${planned.ref} is not a saved case of ${repo} (read the feature with testSuite_read, or use ref agent for a new case)`];
  }

  if (saved.status === "Retired") {
    return [`${label}: ${saved.id} is retired and takes no change`];
  }

  const changed = textChanged(planned, saved);

  return [...(changed && !planned.change_reason?.trim() ? [`${label} changes ${saved.id}: give change_reason, or plan the case as it is saved`] : []), ...(changed ? sizeProblems(planned, label) : [])];
}

function sizeProblems(planned: PlannedInput, label: string): string[] {
  const long = [planned.criterion, planned.source ?? "", planned.data, planned.expected, ...planned.steps].some((field) => field.length > FIELD_MAX);

  return [
    ...(planned.title.length > TITLE_MAX ? [`${label}: the title is at most ${TITLE_MAX} characters`] : []),
    ...(planned.steps.length > STEPS_MAX ? [`${label}: a case has at most ${STEPS_MAX} steps`] : []),
    ...(long ? [`${label}: each field and step is at most ${FIELD_MAX.toLocaleString("en-US")} characters`] : []),
  ];
}
