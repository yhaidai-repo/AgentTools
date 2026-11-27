import type { PromoteRuleRef } from "./PromoteRuleRef";

export interface PromoteRulesRequest {
  category: string;
  rule: string;
  appliesTo: string;
  why: string;
  rules: PromoteRuleRef[];
}
