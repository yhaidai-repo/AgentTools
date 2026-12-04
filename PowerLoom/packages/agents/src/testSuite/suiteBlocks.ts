import { matchingTestCases, renderTestCasesFull, testSuiteFeatures, type TestCaseFile, type TestSuiteFeature } from "@powerloom/core";
import type { SuiteRunState } from "./models/SuiteRunState";

const NO_REPO = "none: this run has no repo (no test-suite block, and the task opened none), so the cases it plans are not saved; say so in the report.";

// The suite blocks of a build run's first message: the repos' features with counts, the saved cases of the block's features, and the feature notes to read
// as criteria. `canRead` is whether the run has testSuite_read, for the features it touches that the block didn't name.
export function suiteBlocks(state: SuiteRunState, canRead: boolean): string[] {
  return [suiteFeaturesBlock(state, canRead), ...suiteCasesBlocks(state), ...criteriaNotesBlocks(state)];
}

export function suiteFeaturesBlock(state: SuiteRunState, canRead: boolean): string {
  const { scope } = state;

  if (scope.repos.length === 0) {
    return `<suite-features>\n${NO_REPO}\n</suite-features>`;
  }

  return ["<suite-features>", introLine(state, canRead), ...scope.repos.map((repo) => repoLines(state, repo)), "</suite-features>"].join("\n");
}

function introLine(state: SuiteRunState, canRead: boolean): string {
  const { scope } = state;
  const where = scope.repos.length === 1 ? `of ${scope.repos[0]}` : `of ${scope.repos.join(", ")} (each case you plan names its repo)`;
  const reading = canRead ? "Read the features your change touches with testSuite_read before you plan." : "";

  return `The test cases saved ${where}, by feature. Every case you plan joins a feature (a listed one, or a new slug); a saved case that already covers a criterion is cited by its ref CASE-<n>, not planned again. ${reading}`.trim();
}

function repoLines(state: SuiteRunState, repo: string): string {
  const key = state.keys.find((entry) => entry.repo.toLowerCase() === repo.toLowerCase())?.key ?? repo;
  const features = testSuiteFeatures(state.files.filter((file) => file.repo.toLowerCase() === key.toLowerCase()));
  const lines = features.length === 0 ? ["  none saved yet: every feature you plan starts one."] : features.map(featureLine);

  return [`${repo}:`, ...lines].join("\n");
}

function featureLine(feature: TestSuiteFeature): string {
  const notes = feature.featureNotes.length > 0 ? ` · criteria: ${feature.featureNotes.join(", ")}` : "";

  return `  - ${feature.repo}/${feature.feature}: ${feature.active} Active, ${feature.draft} Draft, ${feature.retired} Retired${notes}`;
}

function suiteCasesBlocks(state: SuiteRunState): string[] {
  const files = featureFiles(state);

  if (state.scope.features.length === 0) {
    return [];
  }

  const open = files.map((file) => ({ ...file, cases: matchingTestCases(file.cases, { statuses: ["Active", "Draft"] }) })).filter((file) => file.cases.length > 0);
  const text = open.length > 0 ? renderTestCasesFull(open) : `none saved for ${state.scope.features.join(", ")}: every case you plan is new.`;

  return [`<suite-cases>\nThe Active and Draft cases of the task's features, each with the version a change of it sends as basedOn:\n${text}\n</suite-cases>`];
}

function criteriaNotesBlocks(state: SuiteRunState): string[] {
  const { scope, notesFound } = state;
  const featureNotes = featureFiles(state).flatMap((file) => file.featureNotes);
  const notes = [...new Set([...notesFound, ...featureNotes])];
  const missing = scope.notes.filter((path) => !notesFound.includes(path));

  if (notes.length === 0 && missing.length === 0) {
    return [];
  }

  const lines = [
    ...(notes.length > 0 ? ["Read these feature notes with read_doc: they are the criteria the cases are checked against. Quote the note and its heading in each case's source ([[note]] § heading).", ...notes.map((path) => `- ${path}`)] : []),
    ...(missing.length > 0 ? [`Not in the vault, so not usable: ${missing.join(", ")}.`] : []),
  ];

  return [`<criteria-notes>\n${lines.join("\n")}\n</criteria-notes>`];
}

// The notes of the features the task names, in every repo of the scope.
function featureFiles(state: SuiteRunState): TestCaseFile[] {
  const wanted = state.scope.features.map((feature) => feature.toLowerCase());

  return state.files.filter((file) => wanted.includes(file.feature.toLowerCase()));
}
