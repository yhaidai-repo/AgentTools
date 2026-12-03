import type { TestCaseOrigin } from "../models/TestCaseOrigin";
import type { TestCaseRetirement } from "../models/TestCaseRetirement";
import type { TestCaseStatus } from "../models/TestCaseStatus";

export interface TestCaseStatusLine {
  status: TestCaseStatus;
  origin: TestCaseOrigin;
  createdOn: string | null;
  updatedOn: string | null;
  updateReason: string | null;
  /** The status line's own part of a retirement: `replaced by CASE-n (date)` or `retired (date)`; null when it has none. */
  outcome: Pick<TestCaseRetirement, "date" | "replacedBy"> | null;
}

// `> **Active** · agent · Created: 2026-12-04 · Updated: 2026-12-06 (reason)`, a retired case's ends with `· replaced by CASE-020 (date)` or `· retired (date)`.
const STATUS_LINE = /^> \*\*(\w+)\*\* · (agent|hand|ado)([^\r\n]*)/m;
const CREATED = / · Created: (\S+)/;
const UPDATED = / · Updated: (\d{4}-\d{2}-\d{2}) \((.*?)\)(?= · (?:replaced by|retired) |\s*$)/;
const OUTCOME = / · (?:replaced by (CASE-\d+) \(([^)]*)\)|retired \(([^)]*)\))\s*$/;

export function parseTestCaseStatusLine(recordText: string, resolvedHeading: boolean): TestCaseStatusLine {
  const match = STATUS_LINE.exec(recordText);
  const tail = match?.[3] ?? "";
  const updated = UPDATED.exec(tail);

  return {
    status: resolvedHeading ? "Retired" : statusOf(match?.[1]),
    origin: (match?.[2] as TestCaseOrigin | undefined) ?? "hand",
    createdOn: CREATED.exec(tail)?.[1] ?? null,
    updatedOn: updated?.[1] ?? null,
    updateReason: updated?.[2] ?? null,
    outcome: outcomeOf(tail),
  };
}

// No status line, or Active, is Active; Draft is Draft; any other word reads as Retired (as the API's parser does).
function statusOf(word: string | undefined): TestCaseStatus {
  const lower = word?.toLowerCase();

  if (lower === undefined || lower === "active") {
    return "Active";
  }

  return lower === "draft" ? "Draft" : "Retired";
}

function outcomeOf(tail: string): TestCaseStatusLine["outcome"] {
  const match = OUTCOME.exec(tail);

  if (!match) {
    return null;
  }

  return match[1] ? { replacedBy: match[1], date: match[2] } : { replacedBy: null, date: match[3] };
}
