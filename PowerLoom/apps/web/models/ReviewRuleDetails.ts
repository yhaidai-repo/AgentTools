// A code rule a Better Review run added (code_review.details.rules). Category and scope are absent before code rules
// had them: such a rule is a repo rule under General.
export interface ReviewRuleDetails {
  id: string | null;
  kind: "decision" | "lesson";
  rule: string;
  appliesTo: string;
  source: string;
  category?: string;
  scope?: "repo" | "global";
}
