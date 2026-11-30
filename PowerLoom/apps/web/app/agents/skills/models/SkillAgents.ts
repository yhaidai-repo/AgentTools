// The agents a skill's row names.
export interface SkillAgents {
  /** The enabled agents whose definition lists the skill. */
  holders: string[];
  /** The enabled agents that loaded it in the period without listing it. */
  loaders: string[];
}
