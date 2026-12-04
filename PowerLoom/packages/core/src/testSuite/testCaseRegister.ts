import type { TestCase } from "../models/TestCase";
import type { TestCaseFile } from "../models/TestCaseFile";
import { scanLines } from "../codeRules/codeRuleLines";
import { parseTestCaseFrontmatter } from "./testCaseFrontmatter";
import { parseTestCaseLastResult } from "./testCaseLastResult";
import { featureOfPath, keyOfPath } from "./testCasePaths";
import { parseTestCaseStatusLine } from "./testCaseStatusLine";
import { testCaseVersion } from "./testCaseVersion";

export { TEST_CASES_FOLDER, testCasesFolderOf } from "./testCasePaths";

const RECORD_HEADING = /^### (\[RESOLVED\] )?(CASE-(\d+))\b[ \t]*(.*)$/;
const ANY_HEADING = /^#{1,3} \S/;
const FIELD_LINE = /^- (Criterion|Source|Data|Expected|Last result|Retired):[ \t]*([^\r\n]*)/gm;
const STEPS_BLOCK = /^- Steps:[^\r\n]*(?:\r?\n[ \t]+\d+\.[^\r\n]*)*/m;
const STEP_LINE = /^[ \t]+\d+\.[ \t]*([^\r\n]*)/gm;
const MARKER = /<!-- powerloom-case:([0-9a-f]{12}) -->/;
const NO_DATA = "none";
const NO_RESULT = "none";

// The records of a test cases note (written by the API's TestCases slice): `### CASE-nnn <title>` headings, each with a status line, one line per
// field, a numbered `- Steps:` list, a `- Last result:` line and the run's identity marker. A record runs to the next `#`-`###` heading; a heading in a
// fenced block is no heading. `path` is the note's path in the vault: the repo key is its folder, the feature its file name.
export function parseTestCases(noteText: string, path: string): TestCase[] {
  const lines = scanLines(noteText).filter((line) => !line.fenced);
  const boundaries = lines.filter((line) => ANY_HEADING.test(line.text)).map((line) => line.start);

  return lines.flatMap((line) => {
    const heading = RECORD_HEADING.exec(line.text);

    if (!heading) {
      return [];
    }

    const end = boundaries.find((boundary) => boundary > line.start) ?? noteText.length;

    return [caseOf(heading, noteText.slice(line.start, end).trim(), path)];
  });
}

// The note with its frontmatter: the repo key and the feature are the frontmatter's, else the path's.
export function parseTestCaseFile(noteText: string, path: string): TestCaseFile {
  const frontmatter = parseTestCaseFrontmatter(noteText);
  const repo = frontmatter.repo ?? keyOfPath(path);
  const feature = frontmatter.feature ?? featureOfPath(path);

  return {
    path,
    repo,
    feature,
    title: frontmatter.title ?? `Test cases – ${repo} · ${feature}`,
    featureNotes: frontmatter.featureNotes,
    cases: parseTestCases(noteText, path).map((testCase) => ({ ...testCase, repo, feature })),
  };
}

function caseOf(heading: RegExpExecArray, text: string, path: string): TestCase {
  const status = parseTestCaseStatusLine(text, heading[1] !== undefined);
  const fields = fieldsOf(text);
  const data = fields.get("Data") ?? "";

  return {
    id: heading[2],
    number: Number(heading[3]),
    repo: keyOfPath(path),
    feature: featureOfPath(path),
    path,
    title: heading[4].trim(),
    status: status.status,
    origin: status.origin,
    createdOn: status.createdOn,
    updatedOn: status.updatedOn,
    updateReason: status.updateReason,
    criterion: fields.get("Criterion") ?? "",
    source: fields.get("Source") ?? "",
    data: data === NO_DATA ? "" : data,
    steps: stepsOf(text),
    expected: fields.get("Expected") ?? "",
    lastResult: lastResultOf(fields.get("Last result")),
    retirement: status.status === "Retired" ? { date: status.outcome?.date ?? null, reason: fields.get("Retired") ?? "", replacedBy: status.outcome?.replacedBy ?? null } : null,
    identity: MARKER.exec(text)?.[1] ?? null,
    version: testCaseVersion(text),
    text,
  };
}

function lastResultOf(value: string | undefined) {
  return value === undefined || value === NO_RESULT ? null : parseTestCaseLastResult(value);
}

// The first line of each field label, as a person may have left a second one.
function fieldsOf(text: string): Map<string, string> {
  const fields = new Map<string, string>();

  for (const line of text.matchAll(FIELD_LINE)) {
    if (!fields.has(line[1])) {
      fields.set(line[1], line[2].trim());
    }
  }

  return fields;
}

function stepsOf(text: string): string[] {
  const block = STEPS_BLOCK.exec(text)?.[0] ?? "";

  return [...block.matchAll(STEP_LINE)].map((step) => step[1].trim());
}
