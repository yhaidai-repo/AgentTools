// One statement the conflict check compares: a review rule, or a line of the repo's coding skill.
export interface RuleStatement {
  /** "RV-005", or "<skill> line 95" for a skill line. */
  ref: string;
  text: string;
  /** The rule ids the statement cites ("(RV-005)" in a skill line); a statement never conflicts with what it cites. */
  cites: string[];
  /** True for a skill line: two lines of the same skill aren't compared. */
  fromSkill: boolean;
}
