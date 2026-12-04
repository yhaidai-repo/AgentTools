import type { TestCase } from "../models/TestCase";
import type { TestCaseQuery } from "../models/TestCaseQuery";

// The cases a query leaves, in the order given. Ids compare by number (CASE-14 and CASE-014 are one case).
export function matchingTestCases(cases: TestCase[], query: TestCaseQuery): TestCase[] {
  const numbers = query.ids?.map(numberOf);
  const words = (query.search ?? "").toLowerCase().split(/\s+/).filter(Boolean);

  return cases.filter((testCase) => hasStatus(testCase, query) && hasResult(testCase, query) && hasId(testCase, numbers) && mentionsAll(testCase, words));
}

function numberOf(id: string): number {
  return Number(id.replace(/^CASE-/i, ""));
}

function hasStatus(testCase: TestCase, query: TestCaseQuery): boolean {
  return query.statuses === undefined || query.statuses.includes(testCase.status);
}

function hasResult(testCase: TestCase, query: TestCaseQuery): boolean {
  if (query.lastResult === undefined) {
    return true;
  }

  return query.lastResult === "never" ? testCase.lastResult === null : testCase.lastResult?.verdict === query.lastResult;
}

function hasId(testCase: TestCase, numbers: number[] | undefined): boolean {
  return numbers === undefined || numbers.includes(testCase.number);
}

function mentionsAll(testCase: TestCase, words: string[]): boolean {
  const haystack = [testCase.id, testCase.title, testCase.criterion, testCase.source, testCase.feature].join("\n").toLowerCase();

  return words.every((word) => haystack.includes(word));
}
