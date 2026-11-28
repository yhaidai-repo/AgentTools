import type { SkillFolder } from "@/models/SkillFolder";
import { categoryColorOf } from "@/lib/categoryColors";
import type { SkillGroup } from "./models/SkillGroup";
import type { SkillListRow } from "./models/SkillListRow";
import { NO_CATEGORY } from "./skillList";

// The categories in use, by name, with the skills that have none last.
export function categoriesOf(rows: SkillListRow[]): string[] {
  return [...new Set(rows.map((row) => row.category))].sort(compareCategories);
}

// The rows of the chosen category (empty: any) whose name or description has the searched words.
export function matchingSkills(rows: SkillListRow[], search: string, category: string): SkillListRow[] {
  const sought = search.toLowerCase();

  return rows.filter((row) => (category === "" || row.category === category) && `${row.name} ${row.description}`.toLowerCase().includes(sought));
}

// By folder, in the order runs search them, then by category; `categories` are all those in use, for the colours.
export function skillGroups(rows: SkillListRow[], folders: SkillFolder[], categories: string[]): SkillGroup[] {
  return folders.flatMap((folder) => folderGroups(folder, rows.filter((row) => row.folder === folder.path), categories));
}

function folderGroups(folder: SkillFolder, rows: SkillListRow[], categories: string[]): SkillGroup[] {
  return categoriesOf(rows).map((category) => ({ folderLabel: folder.label, category, color: categoryColorOf(categories, category, NO_CATEGORY), rows: rows.filter((row) => row.category === category) }));
}

function compareCategories(a: string, b: string): number {
  return Number(a === NO_CATEGORY) - Number(b === NO_CATEGORY) || a.localeCompare(b);
}
