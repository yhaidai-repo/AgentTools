// Which of a repo's review rules its coding skill already cites by id, and which it lacks.
export interface SkillRuleCoverage {
  skill: string;
  /** Active rules the skill cites, e.g. "(RV-005)" or "(RV-021 to RV-025)". */
  cited: string[];
  /** Active rules the skill doesn't cite yet: what a person or a chat adds to the skill. */
  missing: { id: string; title: string }[];
  /** Retired rules the skill still cites: check the skill line still says what the team wants. */
  citesRetired: string[];
  /** Ids the skill cites that the register doesn't have. */
  unknown: string[];
}
