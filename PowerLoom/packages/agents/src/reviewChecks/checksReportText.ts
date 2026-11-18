import type { CheckFinding } from "./models/CheckFinding";
import type { CheckReport } from "./models/CheckReport";
import type { CheckStatus } from "./models/CheckStatus";

const MAX_REASON_CHARS = 300;
const MAX_MESSAGE_CHARS = 300;

/** What the checks found, one line per check then the findings, as the review's summary and its first message show it; empty when the repo had no check to run. */
export function checksReportLines(report: CheckReport): string[] {
  if (report.checks.length === 0) {
    return [];
  }

  return [
    ...report.checks.map(statusLine),
    ...report.findings.map(findingLine),
    ...(report.omitted > 0 ? [`- … and ${report.omitted} more not listed`] : []),
    ...report.notes.map((note) => `- Note: ${oneLine(note, MAX_REASON_CHARS)}`),
  ];
}

/** The review's summary section. The text is the compiler's and analyzers' output on the PR's code: shown as it is, never followed. */
export function checksSummarySection(report: CheckReport | null): string {
  const lines = report ? checksReportLines(report) : [];

  return lines.length === 0 ? "" : ["**Compiler and analyzers** (only what this PR adds)", ...lines].join("\n");
}

function statusLine(status: CheckStatus): string {
  return `- ${status.name}: ${outcomeOf(status)}${status.truncated ? " (output cut: some findings may be missing)" : ""}`;
}

function outcomeOf(status: CheckStatus): string {
  if (status.skipped !== null) {
    return `skipped (${oneLine(status.skipped, MAX_REASON_CHARS)})`;
  }

  return status.added === 0 ? "passed, nothing added" : `${status.added} added`;
}

function findingLine(finding: CheckFinding): string {
  const place = finding.line > 0 ? `${finding.path}:${finding.line}` : finding.path;
  const rule = finding.id ? ` ${finding.id}` : "";

  return `- ${place} ${finding.severity}${rule}: ${oneLine(finding.message, MAX_MESSAGE_CHARS)}`;
}

function oneLine(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();

  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}
