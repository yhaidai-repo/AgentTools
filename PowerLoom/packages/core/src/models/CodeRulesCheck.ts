import type { CodeRuleConflict } from "./CodeRuleConflict";
import type { GlobalRepeat } from "./GlobalRepeat";
import type { SkillRuleCoverage } from "./SkillRuleCoverage";

// A repo's code rules checked as `codeRules.check` answers: duplicates, conflict candidates and the skill's coverage.
export interface CodeRulesCheck {
  path: string;
  activeRules: number;
  /** The active rules of the vault's global note, checked with the repo's. */
  globalRules: number;
  /** Active rules of one note with the same instruction and scope; the first id is the one to keep. */
  duplicates: { ids: string[]; title: string }[];
  /** Active repo rules that repeat or overlap an active global rule: each is a duplicate to fix (retire it as replaced by the GR id, or trim it to its repo-specific part). */
  repeatsOfGlobal: GlobalRepeat[];
  conflicts: CodeRuleConflict[];
  /** Null when no skill was named. */
  skill: SkillRuleCoverage | null;
}
