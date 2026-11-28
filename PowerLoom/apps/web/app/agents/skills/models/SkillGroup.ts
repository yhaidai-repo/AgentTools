import type { SkillListRow } from "./SkillListRow";

// The Skills tab's rows of one folder and category.
export interface SkillGroup {
  folderLabel: string;
  category: string;
  /** The category's CSS colour, the same wherever the category shows. */
  color: string;
  rows: SkillListRow[];
}
