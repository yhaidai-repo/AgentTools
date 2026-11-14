import type { CodeRuleConflict } from "./CodeRuleConflict";
import type { SkillRuleCoverage } from "./SkillRuleCoverage";

// A repo's code rules checked as `codeRules.check` answers: duplicates, conflict candidates and the skill's coverage.
export interface CodeRulesCheck {
  path: string;
  activeRules: number;
  /** The active rules of the vault's global note, checked with the repo's. */
  globalRules: number;
  /** Active rules with the same instruction and scope; the first id is the one to keep. */
  duplicates: { ids: string[]; title: string }[];
  conflicts: CodeRuleConflict[];
  /** Null when no skill was named. */
  skill: SkillRuleCoverage | null;
}
