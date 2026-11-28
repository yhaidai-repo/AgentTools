import { STARTER_CODE_RULE_CATEGORIES } from "@powerloom/core";
import type { ReactNode } from "react";
import { Pager } from "@/components/Pager";
import { replacementsByNoteOf } from "@/lib/codeRuleChoices";
import { readCodeRuleNotes } from "@/lib/codeRuleNotes";
import { codeRuleCategoriesOf, codeRuleFilterOf, codeRuleNotesOf, filterCodeRules, orderCodeRules } from "@/lib/codeRuleRows";
import { obsidianDocsLink } from "@/lib/obsidian";
import { vaultUrl } from "@/lib/vaultUrl";
import type { CodeRuleRow } from "@/models/CodeRuleRow";
import { CodeRuleFilters } from "./CodeRuleFilters";
import { CodeRulesTable } from "./CodeRulesTable";

const PAGE_SIZES = [25, 50, 100];

type CodeRulesParams = { note?: string; category?: string; rules?: string; q?: string; page?: string; size?: string };

// The vault's code rules (user decision 2026-11-27): every rule of the code-rules notes, in use first, to read, filter and,
// for the repo rules in use, to select.
export async function CodeRulesTab({ root, vault, params, tabs }: { root: string; vault: string; params: CodeRulesParams; tabs: ReactNode }) {
  const all = await readCodeRuleNotes(root);

  if (all.length === 0) {
    return <><div className="tab-bar">{tabs}</div><p className="quiet-line">No code rules yet. Reviews add one when you decline a fix with a reason, or when another reviewer catches something the review missed.</p></>;
  }

  const filter = codeRuleFilterOf(params, all);
  const withoutStatus = filterCodeRules(all, { ...filter, onlyActive: false });
  const rows = orderCodeRules(filter.onlyActive ? withoutStatus.filter((row) => row.isActive) : withoutStatus);
  const size = PAGE_SIZES.includes(Number(params.size)) ? Number(params.size) : PAGE_SIZES[0];
  const pages = Math.max(Math.ceil(rows.length / size), 1);
  const page = Math.min(Math.max(Number(params.page) || 1, 1), pages);

  const pageRows = rows.slice((page - 1) * size, page * size);

  return (
    <>
      <div className="tab-bar">{tabs}</div>
      <CodeRuleFilters filter={filter} notes={codeRuleNotesOf(all)} categories={codeRuleCategoriesOf(all)} inUseCount={withoutStatus.filter((row) => row.isActive).length} allCount={withoutStatus.length} />
      <p className="hint">Reviews, plans and builds follow these rules; a review adds one when you decline a fix with a reason or another reviewer catches what it missed. Tick repo rules that hold for every repo to merge them into one global rule. Open a rule&apos;s id to edit it in Obsidian.</p>
      {rows.length === 0 ? <p className="quiet-line">No rules match these filters.</p> : <CodeRulesTable rows={pageRows} noteLinks={noteLinksOf(pageRows, vault)} replacementsByNote={replacementsByNoteOf(all)} categories={promoteCategoriesOf(all)} bandCategories={codeRuleCategoriesOf(all)} />}
      {rows.length > size && <Pager page={page} size={size} sizes={PAGE_SIZES} pages={pages} total={rows.length} noun="rules" hrefOf={(change) => vaultUrl({ tab: "rules", note: filter.note, category: filter.category, rules: filter.onlyActive ? "active" : "all", q: filter.search, page: change.page, size: change.size ?? size })} />}
    </>
  );
}

// The categories a global rule can go under: the notes' own and the starter ones. Merged here, because core can't be
// imported into the client dialog (it pulls in the database driver).
function promoteCategoriesOf(rows: CodeRuleRow[]): string[] {
  return [...new Set([...codeRuleCategoriesOf(rows), ...STARTER_CODE_RULE_CATEGORIES])].sort((a, b) => a.localeCompare(b));
}

// Resolved here because the table is a client component and the link reads the server's environment.
function noteLinksOf(rows: CodeRuleRow[], vault: string): Record<string, string | null> {
  return Object.fromEntries(rows.map((row) => [row.path, obsidianDocsLink(row.path, vault)]));
}
