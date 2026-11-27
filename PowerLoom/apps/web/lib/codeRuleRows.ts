import type { CodeRuleFilter } from "@/models/CodeRuleFilter";
import type { CodeRuleNote } from "@/models/CodeRuleNote";
import type { CodeRuleRow } from "@/models/CodeRuleRow";

const ALL = "all";
const GLOBAL_NOTE = "global";

export function filterCodeRules(rows: CodeRuleRow[], filter: CodeRuleFilter): CodeRuleRow[] {
  const search = filter.search.trim().toLowerCase();

  return rows.filter((row) => matchesNote(row, filter) && matchesCategory(row, filter) && (!filter.onlyActive || row.isActive) && matchesSearch(row, search));
}

function matchesNote(row: CodeRuleRow, filter: CodeRuleFilter): boolean {
  return filter.note === ALL || row.note === filter.note;
}

function matchesCategory(row: CodeRuleRow, filter: CodeRuleFilter): boolean {
  return filter.category === ALL || row.category === filter.category;
}

function matchesSearch(row: CodeRuleRow, search: string): boolean {
  if (search === "") {
    return true;
  }

  return [row.id, row.title, row.appliesTo, row.why].some((text) => text.toLowerCase().includes(search));
}

// Note (global first, then repos A to Z), then category, then the id's number.
export function orderCodeRules(rows: CodeRuleRow[]): CodeRuleRow[] {
  return [...rows].sort((a, b) => compareNotes(a.note, b.note) || a.category.localeCompare(b.category) || numberOf(a.id) - numberOf(b.id));
}

function compareNotes(a: string, b: string): number {
  if (a === b) {
    return 0;
  }

  if (a === GLOBAL_NOTE || b === GLOBAL_NOTE) {
    return a === GLOBAL_NOTE ? -1 : 1;
  }

  return a.localeCompare(b);
}

function numberOf(id: string): number {
  return Number(id.slice(id.indexOf("-") + 1)) || 0;
}

// The notes found, global first then repos A to Z, each with its rules in use.
export function codeRuleNotesOf(rows: CodeRuleRow[]): CodeRuleNote[] {
  const notes = new Map<string, CodeRuleNote>();

  for (const row of rows) {
    const known = notes.get(row.note) ?? { note: row.note, repo: row.repo, path: row.path, activeCount: 0 };

    notes.set(row.note, { ...known, activeCount: known.activeCount + (row.isActive ? 1 : 0) });
  }

  return [...notes.values()].sort((a, b) => compareNotes(a.note, b.note));
}

export function codeRuleCategoriesOf(rows: CodeRuleRow[]): string[] {
  return [...new Set(rows.map((row) => row.category))].sort((a, b) => a.localeCompare(b));
}

// An unknown note or category falls back to "all", a status other than "all" to the rules in use.
export function codeRuleFilterOf(params: Record<string, string | undefined>, rows: CodeRuleRow[]): CodeRuleFilter {
  const notes = codeRuleNotesOf(rows).map((note) => note.note);
  const categories = codeRuleCategoriesOf(rows);

  return {
    note: notes.find((note) => note === params.note) ?? ALL,
    category: categories.find((category) => category === params.category) ?? ALL,
    onlyActive: params.rules !== "all",
    search: params.q?.trim() ?? "",
  };
}
