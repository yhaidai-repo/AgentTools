import type { CodeRuleBand } from "@/models/CodeRuleBand";
import type { CodeRuleRow } from "@/models/CodeRuleRow";
import { categoryColorOf } from "./categoryColors";

// Rows already in their order (orderCodeRules: note, then category) become one band per note and category, in that order;
// `categories` are all those in use, so a filter never repaints a band.
export function codeRuleBandsOf(rows: CodeRuleRow[], categories: string[]): CodeRuleBand[] {
  return rows.reduce<CodeRuleBand[]>((bands, row) => withRow(bands, row, categories), []);
}

export function noteLabelOf(row: CodeRuleRow): string {
  return row.repo ?? "Global";
}

function withRow(bands: CodeRuleBand[], row: CodeRuleRow, categories: string[]): CodeRuleBand[] {
  const last = bands.at(-1);

  if (last && last.noteLabel === noteLabelOf(row) && last.category === row.category) {
    return [...bands.slice(0, -1), { ...last, rows: [...last.rows, row] }];
  }

  return [...bands, { noteLabel: noteLabelOf(row), category: row.category, color: categoryColorOf(categories, row.category), rows: [row] }];
}
