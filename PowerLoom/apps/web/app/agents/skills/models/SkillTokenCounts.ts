// Estimated tokens by loading level.
export interface SkillTokenCounts {
  /** The description: always in an agent's context. */
  always: number;
  /** The body: loaded when the agent uses the skill. */
  onUse: number;
  /** The linked Markdown files: read when needed. */
  linked: number;
}
