import type { SuiteReportInput } from "./models/SuiteReportInput";
import type { SuiteRunState } from "./models/SuiteRunState";
import { findSuiteCase, suiteIdOf } from "./suiteCaseRefs";

// A regression's report names only the batch's saved cases, changes none of them, and gives each case one result (once the report is complete): the
// cases were approved when they first ran, so a run that edits one, or replays another, is refused.
export function regressionReportProblems(input: SuiteReportInput, state: SuiteRunState): string[] {
  const batch = new Set(state.batch.cases.map(suiteIdOf));
  const repo = state.scope.repos[0] ?? null;

  return [...input.cases.flatMap((planned) => caseProblems(planned, state, batch, repo)), ...resultProblems(input)];
}

function caseProblems(planned: SuiteReportInput["cases"][number], state: SuiteRunState, batch: Set<string>, repo: string | null): string[] {
  const saved = findSuiteCase(state, repo, planned.ref);

  if (saved === null || !batch.has(suiteIdOf(saved))) {
    return [`case "${planned.title}": a regression replays only the batch's saved cases, by their ref CASE-<n> (${planned.ref} is not one)`];
  }

  return planned.change_reason ? [`case "${planned.title}": a regression changes no case; report ${saved.id} as an outdated_case finding`] : [];
}

function resultProblems(input: SuiteReportInput): string[] {
  const titles = input.cases.map((planned) => planned.title);
  const duplicated = input.results.filter((result, index) => input.results.findIndex((other) => other.case === result.case) !== index);
  const unknown = input.results.filter((result) => !titles.includes(result.case));
  const unrun = input.status === "complete" ? input.cases.filter((planned) => !input.results.some((result) => result.case === planned.title)) : [];

  return [
    ...duplicated.map((result) => `case "${result.case}" has more than one result: a regression gives each case one`),
    ...unknown.map((result) => `result "${result.case}" names no case of the report`),
    ...unrun.map((planned) => `case "${planned.title}" has no result: a complete regression report gives each case one (not_run, with why, when it didn't run)`),
  ];
}
