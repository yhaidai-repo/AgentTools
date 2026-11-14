import type { CodeRuleExample } from "./CodeRuleExample";
import type { CodeRuleKind } from "./CodeRuleKind";
import type { CodeRuleScope } from "./CodeRuleScope";

// One record of a code rules note (`code-rules/<repo>.md` or `code-rules/global.md` in a vault), as written there.
export interface CodeRule {
  id: string;
  title: string;
  /** The `## <Category>` section the record sits in; "General" for a record before any section. */
  category: string;
  /** Global for a `GR-nnn` rule, repo for an `RV-nnn` one. */
  scope: CodeRuleScope;
  /** Null when the status line names no kind (a rule a person wrote). */
  kind: CodeRuleKind | null;
  /** The record's `- Applies to:` line, "" when it has none. */
  appliesTo: string;
  /** False once the user retired it: `[RESOLVED]` in the heading or a status other than Active. */
  active: boolean;
  /** The record's **Example**, null when it has none. */
  example: CodeRuleExample | null;
  /** The record as written, heading included. */
  text: string;
}
