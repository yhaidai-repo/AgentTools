// A relative Markdown link of a SKILL.md's body.
export interface SkillLink {
  line: number;
  /** Where the link starts and ends within its line. */
  start: number;
  end: number;
  /** As written, decoded and without its #fragment. */
  target: string;
  /** The file inside the skill's folder it points at; null when it leaves the folder. */
  path: string | null;
}
