import type { CodeRuleExample } from "./CodeRuleExample";

// A change to one rule: what is sent replaces the rule's instruction, applies-to, why or example; `changeReason` goes on its status line.
export interface UpdateCodeRuleInput {
  /** The repo of an RV-nnn rule; left out for a GR-nnn one. */
  repo?: string;
  id: string;
  rule?: string;
  appliesTo?: string;
  why?: string;
  example?: CodeRuleExample;
  changeReason: string;
}
