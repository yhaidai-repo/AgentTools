import type { LintIssue } from "../models/LintIssue";
import type { LintRuleId } from "../models/LintRuleId";

export function errorIssue(rule: LintRuleId, message: string, line?: number): LintIssue {
  return { rule, severity: "error", message, line };
}

export function warningIssue(rule: LintRuleId, message: string, line?: number): LintIssue {
  return { rule, severity: "warning", message, line };
}

// The same violation twice in a note is reported once, at its first line.
export function distinctIssues(issues: LintIssue[]): LintIssue[] {
  return [...new Map([...issues].reverse().map((issue) => [issueKey(issue), issue])).values()].reverse();
}

export function issueKey(issue: LintIssue): string {
  return `${issue.rule}\n${issue.message}`;
}
