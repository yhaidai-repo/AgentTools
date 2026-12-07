import type { LintChangeInput } from "../models/LintChangeInput";
import type { LintIssue } from "../models/LintIssue";
import { lintNote } from "./lintNote";
import { newIssues } from "./newIssues";

export function lintChange({ previous, ...input }: LintChangeInput): LintIssue[] {
  const current = lintNote(input);

  return previous === null ? current : newIssues(current, lintNote({ ...input, content: previous }));
}
