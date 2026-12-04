import type { SuiteRunState } from "./models/SuiteRunState";

// The suite state of a run that has not read the suite (yet): no repo, so nothing is checked and nothing is saved.
export function emptySuiteState(): SuiteRunState {
  return { loaded: false, scope: { mode: "build", block: null, repos: [], features: [], notes: [], build: "" }, keys: [], files: [], notesFound: [], previous: null, batch: { cases: [], remaining: 0, skippedDrafts: 0 } };
}
