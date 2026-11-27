// What skill.create takes: the folder name, the line agents choose the skill by, and the SKILL.md body.
export interface CreateSkillInput {
  name: string;
  description: string;
  body: string;
  /** Retry a combined form operation only when the editable skill content is identical. */
  reuseIfUnchanged?: boolean;
  /** In the user's upload folder (the Skills tab) instead of PowerLoom's own (a new agent's skill). */
  inUserFolder?: boolean;
  /** The Skills tab group, written as the frontmatter's metadata.category (Claude Code and Codex ignore it). */
  category?: string;
}
