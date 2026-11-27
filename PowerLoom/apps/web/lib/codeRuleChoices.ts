import type { CodeRuleRow } from "@/models/CodeRuleRow";
import type { PromoteCandidate } from "@/models/PromoteCandidate";
import type { RetireTarget } from "@/models/RetireTarget";
import type { RuleChoice } from "@/models/RuleChoice";

const GLOBAL_NOTE = "global";
// Titles run to hundreds of characters; a choice in a list only needs enough to recognise the rule.
const CHOICE_TITLE_LENGTH = 90;

// The rules in use of each note, the ones a retired rule can name as its replacement.
export function replacementsByNoteOf(rows: CodeRuleRow[]): Record<string, RuleChoice[]> {
  const byNote: Record<string, RuleChoice[]> = {};

  for (const row of rows.filter((rule) => rule.isActive)) {
    byNote[row.note] = [...(byNote[row.note] ?? []), { id: row.id, title: shortTitle(row.title) }];
  }

  return byNote;
}

function shortTitle(title: string): string {
  return title.length > CHOICE_TITLE_LENGTH ? `${title.slice(0, CHOICE_TITLE_LENGTH - 1).trimEnd()}…` : title;
}

// A rule is replaced by another rule of its own note or by a global one, never by itself.
export function replacementsFor(row: CodeRuleRow, byNote: Record<string, RuleChoice[]>): RuleChoice[] {
  const global = row.note === GLOBAL_NOTE ? [] : byNote[GLOBAL_NOTE] ?? [];

  return [...(byNote[row.note] ?? []), ...global].filter((choice) => choice.id !== row.id);
}

export function retireTargetOf(row: CodeRuleRow): RetireTarget {
  return { id: row.id, repo: row.repo, title: row.title };
}

// Only repo rules are selectable for a promotion, so the repo is there.
export function promoteCandidateOf(row: CodeRuleRow): PromoteCandidate {
  return { id: row.id, repo: row.repo ?? "", title: row.title, appliesTo: row.appliesTo, why: row.why, category: row.category };
}
