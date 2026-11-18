// A rule taken out of use. `replacedBy` is the id of the rule that now says it; left out, the rule is marked `[RESOLVED]`.
export interface RetireCodeRuleInput {
  /** The repo of an RV-nnn rule; left out for a GR-nnn one. */
  repo?: string;
  id: string;
  reason: string;
  replacedBy?: string;
}
