// A file a skill links or keeps in its folder, as the files list under the skill shows it.
export interface SkillUsedFile {
  path: string;
  /** Null when the SKILL.md links a file the folder doesn't have. */
  size: number | null;
  /** Null for a missing file and for images and other files that aren't text. */
  tokens: number | null;
  isLinked: boolean;
}
