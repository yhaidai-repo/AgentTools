import type { CodeRuleDraft } from "./CodeRuleDraft";

// A rule input checked: the draft, or the problem the agent must fix; neither when the input has no rule.
export interface CheckedRuleDraft {
  draft: CodeRuleDraft | null;
  problem: string | null;
}
