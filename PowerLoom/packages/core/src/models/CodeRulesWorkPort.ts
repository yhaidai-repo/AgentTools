import type { AddCodeRuleInput } from "./AddCodeRuleInput";
import type { ChangedCodeRule } from "./ChangedCodeRule";
import type { Outcome } from "./Outcome";
import type { PromoteCodeRulesInput } from "./PromoteCodeRulesInput";
import type { PromotedCodeRules } from "./PromotedCodeRules";
import type { RetireCodeRuleInput } from "./RetireCodeRuleInput";
import type { UpdateCodeRuleInput } from "./UpdateCodeRuleInput";

// The changes to a vault's code rules notes, made by PowerLoom's API (the one writer: note lock, line endings kept, ids never reused).
// A refusal (a repo rule that repeats an active global one, a rule that is missing or already retired) is an error outcome with the reason.
export interface CodeRulesWorkPort {
  addCodeRule(vault: string, rule: AddCodeRuleInput): Promise<Outcome<ChangedCodeRule>>;
  updateCodeRule(vault: string, change: UpdateCodeRuleInput): Promise<Outcome<ChangedCodeRule>>;
  retireCodeRule(vault: string, retirement: RetireCodeRuleInput): Promise<Outcome<ChangedCodeRule>>;
  promoteCodeRules(vault: string, promotion: PromoteCodeRulesInput): Promise<Outcome<PromotedCodeRules>>;
}
