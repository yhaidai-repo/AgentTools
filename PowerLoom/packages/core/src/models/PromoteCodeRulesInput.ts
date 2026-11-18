import type { CodeRuleExample } from "./CodeRuleExample";
import type { PromotedRepoRule } from "./PromotedRepoRule";

// Repo rules that hold for every repo become one new global rule with its own wording; their sources are merged (`source` adds one).
export interface PromoteCodeRulesInput {
  category: string;
  rule: string;
  appliesTo: string;
  why: string;
  source?: string;
  example?: CodeRuleExample;
  rules: PromotedRepoRule[];
}
