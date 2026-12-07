import type { CheckedNote } from "../../models/CheckedNote";
import type { LintIssue } from "../../models/LintIssue";
import type { ProseLine } from "../../models/ProseLine";
import { frontmatterBlock } from "../../review/noteText";
import { warningIssue } from "../lintIssues";
import { allLines, unfencedLines } from "../noteContent";
import { isDraftPath, noteName } from "../notePlaces";

const MAX_LINES = 80;
// Registers and logs grow with their records; AGENTS.md exempts the rule files too.
const REGISTER_NAME = /(-(index|known-issues|open-questions|glossary|facts)|^(www-log|agents|claude|powerloom))$/i;
const REGISTER_FOLDER = /^(code-rules|test-cases)\//i;

const CODE_FILE = String.raw`\w[\w./\\-]*\.(?:tsx?|jsx?|mjs|cjs|cs|cshtml|razor|csproj|py|sql|ps1|psm1|sh|json|ya?ml|toml|xml|html|s?css|java|go|rs|md)\b`;
const FILE_AND_LINE = new RegExp(`${CODE_FILE}:\\d+`, "g");
const FILE_NAME = new RegExp(CODE_FILE);
const LINE_NUMBER = /\blines? \d+/gi;

const SENSITIVE: [what: string, pattern: RegExp][] = [
  // Loopback and "any address" (127.x, 0.0.0.0) name this PC, not a host to hide.
  ["an IPv4 address", /(?<![\w.])(?!127\.|0\.0\.0\.0(?![\d.]))(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?!\w|\.\d)/g],
  ["a GUID", /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi],
  ["a user profile path", /C:[\\/]+Users[\\/]+/gi],
];

const BUILD_STATE = /\b(uncommitted|not merged|on branch)\b/gi;

export function proseChecks(note: CheckedNote): LintIssue[] {
  return [...tooLong(note), ...lineCitations(note), ...sensitiveValues(note), ...buildStateProse(note)];
}

// The message leaves the count out, so a note that was already too long gets no new violation from an edit.
function tooLong(note: CheckedNote): LintIssue[] {
  const lineCount = note.content.replace(/\n+$/, "").split("\n").length;

  if (lineCount <= MAX_LINES || isLengthExempt(note)) {
    return [];
  }

  return [warningIssue("too-long", `the note is over ${MAX_LINES} lines`)];
}

function isLengthExempt(note: CheckedNote): boolean {
  return REGISTER_NAME.test(noteName(note.path)) || REGISTER_FOLDER.test(note.path) || note.fields?.get("type")?.values[0] === "log";
}

function lineCitations(note: CheckedNote): LintIssue[] {
  return unfencedLines(note.content).flatMap(({ text, line }) =>
    citationsIn(text).map((citation) => warningIssue("line-citation", `cites a line number (${citation}); cite the symbol instead`, line)));
}

function citationsIn(text: string): string[] {
  const file = FILE_NAME.exec(text)?.[0];
  const spelledOut = file ? matches(text, LINE_NUMBER).map((number) => `${file}, ${number}`) : [];

  return [...matches(text, FILE_AND_LINE), ...spelledOut];
}

// Code blocks count here: that is where addresses and ids are pasted.
function sensitiveValues(note: CheckedNote): LintIssue[] {
  return allLines(note.content).flatMap(({ text, line }) =>
    SENSITIVE.flatMap(([what, pattern]) => matches(text, pattern).map((value) => warningIssue("sensitive", `contains ${what} (${value})`, line))));
}

function buildStateProse(note: CheckedNote): LintIssue[] {
  if (isDraftPath(note.path)) {
    return [];
  }

  return bodyLines(note.content).flatMap(({ text, line }) =>
    matches(text, BUILD_STATE).map((words) => warningIssue("build-state-prose", `the body says "${words.toLowerCase()}"; build state belongs in the frontmatter`, line)));
}

function bodyLines(content: string): ProseLine[] {
  const block = frontmatterBlock(content);
  const frontmatterLines = block ? block.split("\n").length + 2 : 0;

  return unfencedLines(content).filter(({ line }) => line > frontmatterLines);
}

function matches(text: string, pattern: RegExp): string[] {
  return [...text.matchAll(pattern)].map((match) => match[0]);
}
