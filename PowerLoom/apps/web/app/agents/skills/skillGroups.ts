import type { SkillGroup } from "./models/SkillGroup";
import type { SkillListRow } from "./models/SkillListRow";
import { NO_CATEGORY } from "./skillList";

const GROUPS: readonly Omit<SkillGroup, "rows">[] = [
  { audience: "agent", label: "Agent playbooks", note: "The job one agent follows on every run", color: "var(--accent)", showsCategory: false },
  { audience: "powerloom", label: "PowerLoom tools", note: "How any agent works inside PowerLoom", color: "var(--accent-2)", showsCategory: true },
  { audience: "external", label: "External", note: "General engineering, your skills and DevHub's", color: "var(--faint)", showsCategory: true },
];

// The categories in use, by name, with the skills that have none last.
export function categoriesOf(rows: SkillListRow[]): string[] {
  return [...new Set(rows.map((row) => row.category))].sort(compareCategories);
}

// The rows of the chosen category (empty: any) whose name or description has the searched words.
export function matchingSkills(rows: SkillListRow[], search: string, category: string): SkillListRow[] {
  const sought = search.toLowerCase();

  return rows.filter((row) => (category === "" || row.category === category) && `${row.name} ${row.description}`.toLowerCase().includes(sought));
}

// By who the skills are for, each group's skills by category and name; a group without skills isn't shown.
export function skillGroups(rows: SkillListRow[]): SkillGroup[] {
  return GROUPS.map((group) => ({ ...group, rows: rows.filter((row) => row.audience === group.audience).sort(compareSkills) })).filter((group) => group.rows.length > 0);
}

function compareSkills(a: SkillListRow, b: SkillListRow): number {
  return compareCategories(a.category, b.category) || a.name.localeCompare(b.name);
}

function compareCategories(a: string, b: string): number {
  return Number(a === NO_CATEGORY) - Number(b === NO_CATEGORY) || a.localeCompare(b);
}
