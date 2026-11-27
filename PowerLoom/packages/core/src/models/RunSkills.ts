import type { Outcome } from "./Outcome";
import type { SkillSummary } from "./SkillSummary";

// The skills as one agent run has them: those it loads (its Config's and its PBI's) and every skill the folders hold.
export interface RunSkills {
  /** A loaded skill's instructions, or the supporting file of it that `file` names; no other skill is read. */
  read(name: string, file?: string): Outcome<{ text: string }>;
  summaries(): Promise<SkillSummary[]>;
}
