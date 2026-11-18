import type { CodeRuleExample } from "./CodeRuleExample";
import type { CodeRuleScope } from "./CodeRuleScope";

// A rule to add to a vault's code rules note: the repo's (`scope` repo, `repo` its name) or the vault's global one.
export interface AddCodeRuleInput {
  scope: CodeRuleScope;
  repo?: string;
  category: string;
  rule: string;
  appliesTo: string;
  why: string;
  source: string;
  example?: CodeRuleExample;
}
