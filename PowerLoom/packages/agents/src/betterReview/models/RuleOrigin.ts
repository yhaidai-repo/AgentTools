import type { CodeRuleDraft } from "./CodeRuleDraft";

// Where a rule comes from: its kind, the thread or comment it rests on, and that text quoted.
export interface RuleOrigin {
  kind: CodeRuleDraft["kind"];
  source: string;
  sourceText: string;
}
