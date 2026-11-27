import Link from "next/link";
import { LinkPicker } from "@/components/LinkPicker";
import { vaultUrl } from "@/lib/vaultUrl";
import type { CodeRuleFilter } from "@/models/CodeRuleFilter";
import type { CodeRuleNote } from "@/models/CodeRuleNote";

interface CodeRuleFiltersProps {
  filter: CodeRuleFilter;
  notes: CodeRuleNote[];
  categories: string[];
  /** The rules the other filters leave, for the In use and All counts. */
  inUseCount: number;
  allCount: number;
}

// Which note (with its rules in use), which category, a text search, and the rules in use or all of them. The note and the
// status are links, the category the shared dropdown (user, 2026-10-18: no unstyled system lists) and the search a GET form,
// so everything lives in the URL.
export function CodeRuleFilters({ filter, notes, categories, inUseCount, allCount }: CodeRuleFiltersProps) {
  const rules = filter.onlyActive ? "active" : "all";
  const hrefWith = (change: Record<string, string>) => vaultUrl({ tab: "rules", note: filter.note, category: filter.category, rules, q: filter.search, ...change });
  const totalInUse = notes.reduce((sum, note) => sum + note.activeCount, 0);

  return (
    <div className="tab-bar register-bar code-rule-bar">
      <nav className="seg" aria-label="Note">
        <Link href={hrefWith({ note: "all" })} className={filter.note === "all" ? "active" : undefined}>All notes<b className="seg-count">{totalInUse}</b></Link>
        {notes.map((note) => (
          <Link key={note.note} href={hrefWith({ note: note.note })} className={filter.note === note.note ? "active" : undefined}>
            {note.repo ?? "Global"}<b className="seg-count">{note.activeCount}</b>
          </Link>
        ))}
      </nav>
      <LinkPicker label="Category" value={filter.category} choices={["all", ...categories].map((category) => ({ key: category, label: category === "all" ? "All categories" : category, href: hrefWith({ category }) }))} />
      <form method="get" action="/vault" className="pbi-filter code-rule-search">
        <input type="hidden" name="tab" value="rules" />
        <input type="hidden" name="note" value={filter.note} />
        <input type="hidden" name="category" value={filter.category} />
        <input type="hidden" name="rules" value={rules} />
        <input name="q" type="search" defaultValue={filter.search} placeholder="Search rules" aria-label="Search rules" size={24} />
      </form>
      <nav className="status-pills" aria-label="In use or all">
        <Link href={hrefWith({ rules: "active" })} className={filter.onlyActive ? "status-pill on" : "status-pill"}>In use <b>{inUseCount}</b></Link>
        <Link href={hrefWith({ rules: "all" })} className={filter.onlyActive ? "status-pill" : "status-pill on"}>All <b>{allCount}</b></Link>
      </nav>
    </div>
  );
}
