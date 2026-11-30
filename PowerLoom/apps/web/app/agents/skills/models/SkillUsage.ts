// How often agents loaded a skill in a period, and which agents did.
export interface SkillUsage {
  loads: number;
  lastLoadedAt: Date | null;
  /** The ids of the agents that loaded it, listed or not. */
  loaders: string[];
}
