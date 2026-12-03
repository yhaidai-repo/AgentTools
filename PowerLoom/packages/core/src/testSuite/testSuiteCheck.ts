import type { TestCase } from "../models/TestCase";
import type { TestCaseFile } from "../models/TestCaseFile";
import type { TestSuiteCheck } from "../models/TestSuiteCheck";

const SOURCE_LINK = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;

/** The vault's notes as links resolve them: a note name or a path, with or without `.md`, compared without case. */
export type NoteExists = (target: string) => boolean;

// A repo's suite checked by code, never changed. `noteExists` answers for a `[[link]]` in a Source and for a feature note's path.
export function checkTestSuite(repo: string, files: TestCaseFile[], noteExists: NoteExists): TestSuiteCheck {
  const cases = files.flatMap((file) => file.cases);
  const live = files.map((file) => ({ file, cases: file.cases.filter((testCase) => testCase.status !== "Retired") }));

  return {
    repo,
    notes: files.length,
    cases: cases.length,
    duplicateTitles: live.flatMap(({ file, cases: inFeature }) => duplicateTitles(file.feature, inFeature)),
    duplicateIds: duplicateIds(cases),
    missingSources: live.flatMap(({ cases: inFeature }) => inFeature.flatMap((testCase) => missingSources(testCase, noteExists))),
    missingFeatureNotes: files.flatMap((file) => file.featureNotes.filter((path) => !noteExists(path)).map((path) => ({ feature: file.feature, path }))),
    neverRun: live.flatMap(({ file, cases: inFeature }) => inFeature.filter((testCase) => testCase.status === "Active" && testCase.lastResult === null).map((testCase) => ({ id: testCase.id, feature: file.feature, title: testCase.title }))),
    featuresWithoutNotes: files.filter((file) => file.featureNotes.length === 0).map((file) => file.feature),
  };
}

function duplicateTitles(feature: string, cases: TestCase[]): TestSuiteCheck["duplicateTitles"] {
  const groups = groupedBy(cases, (testCase) => titleKey(testCase.title));

  return [...groups.values()].filter((group) => group.length > 1).map((group) => ({ feature, title: group[0].title, ids: group.map((testCase) => testCase.id) }));
}

function duplicateIds(cases: TestCase[]): TestSuiteCheck["duplicateIds"] {
  const groups = groupedBy(cases, (testCase) => testCase.number);

  return [...groups.values()].filter((group) => group.length > 1).map((group) => ({ id: group[0].id, paths: [...new Set(group.map((testCase) => testCase.path))] }));
}

function missingSources(testCase: TestCase, noteExists: NoteExists): TestSuiteCheck["missingSources"] {
  const targets = [...testCase.source.matchAll(SOURCE_LINK)].map((link) => link[1].trim());

  return targets.filter((target) => !noteExists(target)).map((note) => ({ id: testCase.id, note }));
}

function titleKey(title: string): string {
  return title.toLowerCase().replaceAll(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function groupedBy<T, K>(items: T[], keyOf: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();

  for (const item of items) {
    groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
  }

  return groups;
}
