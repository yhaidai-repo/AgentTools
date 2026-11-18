import type { CheckFinding } from "./models/CheckFinding";
import type { CheckReport } from "./models/CheckReport";
import type { CheckStatus } from "./models/CheckStatus";

const MAX_NAME_CHARS = 60;
const MAX_PATH_CHARS = 200;
const MAX_ID_CHARS = 40;
const MAX_REASON_CHARS = 300;
const MAX_MESSAGE_CHARS = 300;
const SECTION_TITLE = "**Compiler and analyzers**";
// What markdown reads as a link, an image, emphasis or code: a backslash before it shows it as it is.
const MARKDOWN_SYNTAX = /[\\`*[\]()!]/g;
const URL_SCHEME = /:\/\//g;

/**
 * What the checks found, one line per check then the findings, as the review's summary and its first message show it; empty when the repo had no check to run. Every
 * word of it is compiler output on the PR's code or a file name of the PR, which its author controls: it is cut to one short line, `<` and `>` are replaced (so nothing can
 * close a tag the text sits in) and markdown is escaped (so it shows as text and links nothing). The summary is saved and read again by the next review and the chat, so it is made safe here, once.
 */
export function checksReportLines(report: CheckReport): string[] {
  if (report.checks.length === 0) {
    return [];
  }

  return [
    ...report.checks.map(statusLine),
    ...report.findings.map(findingLine),
    ...(report.omitted > 0 ? [`- … and ${report.omitted} more not listed`] : []),
    ...report.notes.map((note) => `- Note: ${safeText(note, MAX_REASON_CHARS)}`),
  ];
}

/** The review's summary section. */
export function checksSummarySection(report: CheckReport | null): string {
  const lines = report ? checksReportLines(report) : [];

  return lines.length === 0 ? "" : [`${SECTION_TITLE} (only what this PR adds)`, ...lines].join("\n");
}

/** A saved summary without its checks section: the next review runs the checks again and must not read the last run's compiler text as part of its own instructions. */
export function withoutChecksSection(summaryMd: string): string {
  return summaryMd.split("\n\n").filter((section) => !section.startsWith(SECTION_TITLE)).join("\n\n");
}

function statusLine(status: CheckStatus): string {
  return `- ${safeText(status.name, MAX_NAME_CHARS)}: ${outcomeOf(status)}${status.truncated ? " (output cut: some findings may be missing)" : ""}`;
}

function outcomeOf(status: CheckStatus): string {
  if (status.skipped !== null) {
    return `skipped (${safeText(status.skipped, MAX_REASON_CHARS)})`;
  }

  return status.added === 0 ? "passed, nothing added" : `${status.added} added`;
}

function findingLine(finding: CheckFinding): string {
  const path = safeText(finding.path, MAX_PATH_CHARS);
  const place = finding.line > 0 ? `${path}:${finding.line}` : path;
  const rule = finding.id ? ` ${safeText(finding.id, MAX_ID_CHARS)}` : "";

  return `- ${place} ${finding.severity}${rule}: ${safeText(finding.message, MAX_MESSAGE_CHARS)}`;
}

function safeText(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const cut = flat.length > max ? `${flat.slice(0, max)}…` : flat;

  return cut.replaceAll("<", "‹").replaceAll(">", "›").replace(MARKDOWN_SYNTAX, "\\$&").replace(URL_SCHEME, ":\\/\\/");
}
