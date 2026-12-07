import type { LintIssue } from "../models/LintIssue";

export function formatIssue(issue: LintIssue): string {
  const place = issue.line === undefined ? "" : `line ${issue.line}: `;

  return `${issue.severity} [${issue.rule}] ${place}${issue.message}`;
}
