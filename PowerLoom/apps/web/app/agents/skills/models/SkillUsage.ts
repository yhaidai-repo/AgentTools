// How often agents loaded a skill in a period.
export interface SkillUsage {
  loads: number;
  lastLoadedAt: Date | null;
}
