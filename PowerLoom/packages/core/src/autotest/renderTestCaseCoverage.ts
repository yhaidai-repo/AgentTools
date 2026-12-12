import type { AdoTestCase } from "../models/autotest/AdoTestCase";
import type { PlannedCase } from "../models/autotest/PlannedCase";
import type { TestReport } from "../models/autotest/TestReport";
import { casesCiting, testCaseIdsIn } from "./testCaseCitations";

const RUN_VERDICTS: string[] = ["pass", "fail"];

// How many of the PBI's QA test cases a case ran (passed or failed), as "n of m"; null when the PBI has none saved.
export function testCasesRunCount(report: TestReport): string | null {
  const saved = report.adoTestCases ?? [];

  return saved.length === 0 ? null : `${saved.filter((testCase) => isRun(report, testCase)).length} of ${saved.length} QA test cases run`;
}

// One line per QA test case of the PBI: the cases that cite it with their verdicts, or why it wasn't run.
export function testCaseCoverageSection(report: TestReport): string[] {
  const saved = report.adoTestCases ?? [];

  return saved.length === 0 ? [] : ["## QA test cases", saved.map((testCase) => coverageLine(report, testCase)).join("\n")];
}

function coverageLine(report: TestReport, testCase: AdoTestCase): string {
  const citing = casesCiting(report, testCase.id);
  const outcome = citing.length > 0 ? citing.map((planned) => `${caseLabel(planned)} ${verdictOf(report, planned)}`).join(", ") : notRun(report, testCase.id);

  return `- TC-${testCase.id} ${testCase.title}: ${outcome}`;
}

function isRun(report: TestReport, testCase: AdoTestCase): boolean {
  return casesCiting(report, testCase.id).some((planned) => RUN_VERDICTS.includes(verdictOf(report, planned)));
}

function verdictOf(report: TestReport, planned: PlannedCase): string {
  return report.results.findLast((result) => result.case === planned.title)?.verdict ?? "planned";
}

function caseLabel(planned: PlannedCase): string {
  return planned.ref.startsWith("CASE-") ? planned.ref : planned.suiteId?.split("/").pop() ?? planned.title;
}

function notRun(report: TestReport, testCaseId: number): string {
  const detail = report.analysis.find((finding) => testCaseIdsIn(finding.about).includes(testCaseId))?.detail;

  return detail ? `not run: ${detail}` : "not run";
}
