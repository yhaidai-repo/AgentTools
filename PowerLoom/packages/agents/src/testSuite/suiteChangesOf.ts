import type { SuiteChange } from "../autotest/models/SuiteChange";
import type { TestReport } from "../autotest/models/TestReport";
import type { SuiteEntry } from "./models/SuiteEntry";
import type { SuiteRunState } from "./models/SuiteRunState";
import { textChanged } from "./suiteCaseText";
import { suiteIdOfEntry } from "./suiteIdOfEntry";

// What a save did to the suite, for the report: the cases it added, the saved cases whose text it changed (with the reason), and those it refused.
// A case it reused unchanged, or merged into an existing one, is no change.
export function suiteChangesOf(report: TestReport, entries: SuiteEntry[], ids: Map<number, string>, refused: Map<number, string>, state: SuiteRunState): SuiteChange[] {
  const refusals = [...refused].map(([index, reason]) => ({ kind: "refused" as const, id: null, title: report.cases[index].title, reason }));
  const kept = entries.flatMap((entry) => changeOf(report, entry, ids.get(entry.index), state));

  return [...kept, ...refusals];
}

function changeOf(report: TestReport, entry: SuiteEntry, id: string | undefined, state: SuiteRunState): SuiteChange[] {
  const planned = report.cases[entry.index];
  const qualified = suiteIdOfEntry(state, entry, id);

  if (entry.draft === null || qualified === null) {
    return [];
  }

  if (entry.saved) {
    return textChanged(planned, entry.saved) ? [{ kind: "changed", id: qualified, title: planned.title, reason: planned.changeReason ?? null }] : [];
  }

  return isSaved(state, id!, entry.repo) ? [] : [{ kind: "added", id: qualified, title: planned.title, reason: null }];
}

// A new case the API gave the id of a case that was already there is a merge, not an addition.
function isSaved(state: SuiteRunState, id: string, repo: string): boolean {
  const key = (state.keys.find((entry) => entry.repo.toLowerCase() === repo.toLowerCase())?.key ?? repo).toLowerCase();

  return state.files.some((file) => file.repo.toLowerCase() === key && file.cases.some((testCase) => testCase.id === id));
}
