import type { SkillFolderFile } from "./SkillFolderFile";

// What a skill's checks need besides its text; the server reads it, the editor checks the typed text against it.
export interface SkillFacts {
  /** The skill's folder name, which its name: must match. */
  folderName: string;
  files: SkillFolderFile[];
  /** The labels of later folders that hold a skill of this name, which this one hides. */
  shadowedLabels: string[];
  charsPerToken: number;
}
