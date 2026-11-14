import { citedRuleIds, readCodeRulesCommand, scopeOfId, type CodeRulesRead } from "@powerloom/core";
import { runWebCommand } from "./commandContext";
import type { BetterReviewDetails } from "@/models/BetterReviewDetails";
import type { RuleRef } from "@/models/RuleRef";

type ReadRule = CodeRulesRead["rules"][number];

// The note a rule sits in: its scope picks the repo's note or the vault's global one.
export function ruleNotePath(better: BetterReviewDetails, scope: RuleRef["scope"]): string | null {
  return (scope === "global" ? better.globalRulesPath : better.rulesPath) ?? null;
}

// The rules the run added, with the category and scope it gave them (an older review's rule is a repo rule under General).
export function addedRuleRefs(better: BetterReviewDetails): RuleRef[] {
  return better.rules.flatMap((rule) => {
    const scope = rule.scope ?? "repo";

    return rule.id ? [{ id: rule.id, category: rule.category ?? "General", scope, path: ruleNotePath(better, scope) }] : [];
  });
}

// The rule ids the review's words cite: what it said of other reviewers' threads and the replies it suggests. Ids it added
// itself are not listed again.
export function citedRuleIdsOf(better: BetterReviewDetails): string[] {
  const added = new Set(better.rules.map((rule) => rule.id));
  const text = (better.reviewerNotes ?? []).map((note) => `${note.note}\n${note.suggestedReply ?? ""}`).join("\n");

  return citedRuleIds(text).filter((id) => !added.has(id));
}

// A cited rule with its category and scope from the note; a rule the note doesn't have (retired, removed) keeps only its id.
export function citedRuleRefs(better: BetterReviewDetails, ids: string[], read: ReadRule[]): RuleRef[] {
  const byId = new Map(read.map((rule) => [rule.id, rule]));

  return ids.map((id) => {
    const found = byId.get(id);
    const scope = found?.scope ?? scopeOfId(id);

    return { id, category: found?.category ?? null, scope, path: found?.path ?? ruleNotePath(better, scope) };
  });
}

// The rules the review cites, each as a link target. The vault's notes are read only when it cites a rule it didn't add.
export async function loadCitedRuleRefs(vault: string, repo: string, better: BetterReviewDetails): Promise<RuleRef[]> {
  const cited = citedRuleIdsOf(better);

  if (cited.length === 0) {
    return [];
  }

  const read = await runWebCommand(readCodeRulesCommand, { vault, repos: [repo] });

  return citedRuleRefs(better, cited, read.ok ? read.value.rules : []);
}
