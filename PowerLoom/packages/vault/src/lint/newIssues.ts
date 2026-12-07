import type { LintIssue } from "../models/LintIssue";
import { issueKey } from "./lintIssues";

// What an edit added: line numbers move with any edit, so they are not compared.
export function newIssues(current: LintIssue[], previous: LintIssue[]): LintIssue[] {
  const known = new Set(previous.map(issueKey));

  return current.filter((issue) => !known.has(issueKey(issue)));
}
