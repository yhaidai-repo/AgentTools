import { lastResultText, matchingTestCases, type TestCase } from "@powerloom/core";
import type { RepoTestCaseFile } from "@/models/RepoTestCaseFile";
import type { TestCaseFeatureInfo } from "@/models/TestCaseFeatureInfo";
import type { TestCaseFilter, TestCaseResultFilter } from "@/models/TestCaseFilter";
import type { TestCaseRow } from "@/models/TestCaseRow";

const ALL = "all";
const RESULTS: TestCaseResultFilter[] = ["all", "pass", "fail", "blocked", "not_run", "never"];

// The repos (catalogue names) that have notes, A to Z.
export function testCaseReposOf(files: RepoTestCaseFile[]): string[] {
  return [...new Set(files.map((entry) => entry.repoName))].sort((a, b) => a.localeCompare(b));
}

// The features of one repo, or of every repo when `repo` is "all".
export function testCaseFeaturesOf(files: RepoTestCaseFile[], repo: string): string[] {
  const inRepo = files.filter((entry) => repo === ALL || entry.repoName === repo);

  return [...new Set(inRepo.map((entry) => entry.file.feature))].sort((a, b) => a.localeCompare(b));
}

// An unknown repo, feature or result falls back to "all"; a feature the chosen repo lacks too.
export function testCaseFilterOf(params: Record<string, string | undefined>, files: RepoTestCaseFile[]): TestCaseFilter {
  const repo = testCaseReposOf(files).find((name) => name === params.repo) ?? ALL;

  return {
    repo,
    feature: testCaseFeaturesOf(files, repo).find((name) => name === params.feature) ?? ALL,
    result: RESULTS.find((value) => value === params.result) ?? ALL,
    search: params.q?.trim() ?? "",
  };
}

// Each note with only the cases the filter leaves; a note left empty is dropped.
export function filterTestCaseFiles(files: RepoTestCaseFile[], filter: TestCaseFilter): RepoTestCaseFile[] {
  const query = { search: filter.search, ...(filter.result === ALL ? {} : { lastResult: filter.result }) };
  const inScope = files.filter((entry) => (filter.repo === ALL || entry.repoName === filter.repo) && (filter.feature === ALL || entry.file.feature === filter.feature));
  const narrowed = inScope.map((entry) => ({ ...entry, file: { ...entry.file, cases: matchingTestCases(entry.file.cases, query) } }));

  return narrowed.filter((entry) => entry.file.cases.length > 0);
}

export function testCaseFeatureInfoOf(files: RepoTestCaseFile[]): TestCaseFeatureInfo[] {
  return files.map(({ repoName, file }) => ({
    repo: repoName,
    feature: file.feature,
    active: file.cases.filter((testCase) => testCase.status === "Active").length,
    featureNotes: file.featureNotes,
  }));
}

// Repo A to Z, then feature; the cases keep their note's order.
export function testCaseRowsOf(files: RepoTestCaseFile[]): TestCaseRow[] {
  const ordered = [...files].sort((a, b) => a.repoName.localeCompare(b.repoName) || a.file.feature.localeCompare(b.file.feature));

  return ordered.flatMap(({ repoName, file }) => file.cases.map((testCase) => rowOf(testCase, repoName)));
}

function rowOf(testCase: TestCase, repo: string): TestCaseRow {
  const result = testCase.lastResult;

  return {
    key: `${repo}/${testCase.id}`,
    id: testCase.id,
    repo,
    feature: testCase.feature,
    path: testCase.path,
    title: testCase.title,
    status: testCase.status,
    origin: testCase.origin,
    criterion: testCase.criterion,
    source: testCase.source,
    data: testCase.data,
    steps: testCase.steps,
    expected: testCase.expected,
    verdict: result?.verdict ?? null,
    resultDetail: result === null ? "" : lastResultText(testCase).slice(result.verdict.length).trim(),
    history: historyOf(testCase),
  };
}

function historyOf(testCase: TestCase): string {
  const retirement = testCase.retirement;

  if (retirement !== null) {
    return [retirement.replacedBy ? `Replaced by ${retirement.replacedBy}` : "Retired", retirement.date, retirement.reason].filter(Boolean).join(" · ");
  }

  return testCase.updatedOn === null ? "" : `Updated ${testCase.updatedOn}${testCase.updateReason ? ` · ${testCase.updateReason}` : ""}`;
}
