// A code rule a GSD report still names as broken: the report's file, the finding (or "gap") and the rule.
export interface RuleBreak {
  report: string;
  finding: string;
  ruleId: string;
}
