import type { TestCase } from "../models/TestCase";
import type { TestCaseFile } from "../models/TestCaseFile";

// A compact list as a person or chat reads it: per note a heading, then a line per case with its status and last result.
export function renderTestCaseList(files: TestCaseFile[]): string {
  return files.map(listFile).join("\n\n");
}

// The cases as a run's agent reads them to plan or replay: each record as written, then its version (a change sends it as `basedOn`).
export function renderTestCasesFull(files: TestCaseFile[]): string {
  return files.map(fullFile).join("\n\n");
}

export function lastResultText(testCase: TestCase): string {
  const result = testCase.lastResult;

  return result === null ? "never run" : `${result.verdict} ${result.date} build ${result.build} ${result.runId}${result.bug ? ` bug ${result.bug}` : ""}`;
}

function listFile(file: TestCaseFile): string {
  const notes = file.featureNotes.length > 0 ? ` · criteria: ${file.featureNotes.join(", ")}` : "";
  const lines = file.cases.map((testCase) => `- ${testCase.id} [${testCase.status}] ${testCase.title} — ${testCase.criterion} · ${lastResultText(testCase)}`);

  return [`# ${file.repo}/${file.feature} (${file.path})${notes}`, ...lines].join("\n");
}

function fullFile(file: TestCaseFile): string {
  const notes = file.featureNotes.length > 0 ? `\nFeature notes (criteria): ${file.featureNotes.join(", ")}` : "";
  const records = file.cases.map((testCase) => `${testCase.text}\n\nVersion of ${testCase.id}: ${testCase.version}`);

  return [`# ${file.repo}/${file.feature} (${file.path})${notes}`, ...records].join("\n\n");
}
