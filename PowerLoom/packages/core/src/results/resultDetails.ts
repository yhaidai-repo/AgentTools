import type { ResultBodyParts } from "../models/ResultBodyParts";

// A result's body is its short summary first (outcome, blocker, what the user does); everything long (logs, the acceptance table,
// evidence) follows under this heading, which the UI folds away (KI-021). The tool field that carries it is `details`.
export const RESULT_DETAILS_HEADING = "## Details";

const SUMMARY_MAX_CHARS = 900;
const SUMMARY_MAX_LINES = 8;

/** The stored body: the summary, then the details under the Details heading when there are any. */
export function bodyWithDetails(summary: string, details: string | null | undefined): string {
  const trimmed = details?.trim() ?? "";

  return trimmed === "" ? summary : `${summary.trimEnd()}\n\n${RESULT_DETAILS_HEADING}\n\n${trimmed}`;
}

/** The summary and the details of a stored body; a body without the heading is all summary. */
export function splitResultBody(body: string): ResultBodyParts {
  const marker = body.search(new RegExp(`^${RESULT_DETAILS_HEADING}\s*$`, "m"));

  if (marker < 0) {
    return { summary: body.trim(), details: "" };
  }

  return { summary: body.slice(0, marker).trim(), details: body.slice(marker).replace(new RegExp(`^${RESULT_DETAILS_HEADING}\s*`), "").trim() };
}

/** Why a blocked result's summary is too long for the page's first screen, or null: the long parts belong in `details`. */
export function blockedSummaryProblem(summary: string): string | null {
  const lines = summary.split("\n").filter((line) => line.trim() !== "");

  if (summary.length <= SUMMARY_MAX_CHARS && lines.length <= SUMMARY_MAX_LINES) {
    return null;
  }

  return `a blocked result's body is a short summary (at most ${SUMMARY_MAX_LINES} lines, ${SUMMARY_MAX_CHARS} characters): the outcome in 1 line, the blocker in 1-2 lines with one error line, what the user must do in 1 line. Move the logs, the acceptance table and the evidence into details`;
}
