import type { TestCaseFile } from "../models/TestCaseFile";
import type { TestSuiteFeature } from "../models/TestSuiteFeature";

// Each note as a feature with its case counts (retired cases counted apart).
export function testSuiteFeatures(files: TestCaseFile[]): TestSuiteFeature[] {
  return files.map((file) => ({
    repo: file.repo,
    feature: file.feature,
    path: file.path,
    featureNotes: file.featureNotes,
    active: file.cases.filter((testCase) => testCase.status === "Active").length,
    draft: file.cases.filter((testCase) => testCase.status === "Draft").length,
    retired: file.cases.filter((testCase) => testCase.status === "Retired").length,
  }));
}
