import type { CodeRuleScope, CodeRuleWording } from "@powerloom/core";

// A rule a new one is compared with: an active rule of the repo or the vault's global notes (ref "RV-021", "GR-003") or
// one this run drafted from another source, with the category it sits under.
export interface KnownRule extends CodeRuleWording {
  ref: string;
  scope: CodeRuleScope;
  category: string;
}
