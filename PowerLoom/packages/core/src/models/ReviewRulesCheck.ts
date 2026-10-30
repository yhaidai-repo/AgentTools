import type { ReviewRuleConflict } from "./ReviewRuleConflict";
import type { SkillRuleCoverage } from "./SkillRuleCoverage";

// A repo's review rules checked as `reviewRules.check` answers: duplicates, conflict candidates and the skill's coverage.
export interface ReviewRulesCheck {
  path: string;
  activeRules: number;
  /** Active rules with the same instruction and scope; the first id is the one to keep. */
  duplicates: { ids: string[]; title: string }[];
  conflicts: ReviewRuleConflict[];
  /** Null when no skill was named. */
  skill: SkillRuleCoverage | null;
}
