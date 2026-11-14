import type { CodeRuleDraft } from "./CodeRuleDraft";

// The category a rule goes under, and the reason it is new (null for one the note has or the starter list names).
export type RuleCategory = Pick<CodeRuleDraft, "category" | "categoryReason">;
