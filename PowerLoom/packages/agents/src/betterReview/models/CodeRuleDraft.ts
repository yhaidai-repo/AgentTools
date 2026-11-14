import type { CodeRuleExample, CodeRuleScope } from "@powerloom/core";

// A rule this run adds to the vault's code rules (`code-rules/<repo>.md`, or `code-rules/global.md` for a global one): a
// decision the team made (a fix the user declined with a reason the agent accepted) or a lesson (a point another
// reviewer caught and this review missed). Every later review of the repo reads it.
export interface CodeRuleDraft {
  kind: "decision" | "lesson";
  /** One line, as an instruction to the reviewer, e.g. "Don't ask for paging on admin-only lists". */
  rule: string;
  /** Where it applies: paths, layers, kinds of change; "all" when everywhere. */
  appliesTo: string;
  reason: string;
  /** The `## <Category>` section it goes under: a starter category, one the note has, or a new one. */
  category: string;
  /** Why a category the note doesn't have yet is needed; null for a known one. */
  categoryReason: string | null;
  /** Repo: this repo's note, RV id. Global: every repo of the vault, GR id. */
  scope: CodeRuleScope;
  /** A short Do (and Don't) sample, when one makes the rule clearer. */
  example: CodeRuleExample | null;
  /** Where it comes from: "RC-6322-003" or "ADO thread 4412", with the PR. */
  source: string;
  /** The user's answer or the other reviewer's comment it rests on, quoted. */
  sourceText: string;
}
