import type { LintRuleId } from "./LintRuleId";
import type { LintSeverity } from "./LintSeverity";

export interface LintIssue {
  rule: LintRuleId;
  severity: LintSeverity;
  /** Names what is wrong without the line number: `rule` and `message` together tell an old violation from a new one. */
  message: string;
  /** 1-based line in the note, when the violation has one. */
  line?: number;
}
