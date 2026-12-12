import type { PlannedCase } from "../models/autotest/PlannedCase";
import type { TestReport } from "../models/autotest/TestReport";

const TEST_CASE_REF = /\bTC-(\d+)\b/g;

export function testCaseIdsIn(text: string | null | undefined): number[] {
  return [...(text ?? "").matchAll(TEST_CASE_REF)].map((match) => Number(match[1]));
}

// A case cites a test case by its ref or its source.
export function casesCiting(report: TestReport, testCaseId: number): PlannedCase[] {
  return report.cases.filter((planned) => testCaseIdsIn(`${planned.ref} ${planned.source ?? ""}`).includes(testCaseId));
}

// A test case is named in the report when a case, a finding or a result cites it.
export function citedTestCaseIds(report: TestReport): Set<number> {
  const texts = [
    ...report.cases.flatMap((planned) => [planned.ref, planned.source]),
    ...report.analysis.map((finding) => finding.about),
    ...report.results.flatMap((result) => [result.observed, result.criterion]),
  ];

  return new Set(texts.flatMap(testCaseIdsIn));
}
