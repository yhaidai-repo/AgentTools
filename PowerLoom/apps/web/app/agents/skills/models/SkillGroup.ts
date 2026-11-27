import type { SkillListRow } from "./SkillListRow";

// The Skills tab's rows of one folder and category.
export interface SkillGroup {
  folderLabel: string;
  category: string;
  rows: SkillListRow[];
}
