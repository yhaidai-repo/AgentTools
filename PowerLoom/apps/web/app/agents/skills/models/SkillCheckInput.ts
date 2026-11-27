import type { SkillFacts } from "./SkillFacts";

export interface SkillCheckInput extends SkillFacts {
  /** The whole SKILL.md. */
  content: string;
}
