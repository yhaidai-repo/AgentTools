import type { LintIssue } from "./LintIssue";

export interface LintedFile {
  path: string;
  issues: LintIssue[];
}
