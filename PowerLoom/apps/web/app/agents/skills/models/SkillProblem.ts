import type { SkillProblemSeverity } from "./SkillProblemSeverity";

// Something about a SKILL.md worth fixing, on the line it is about.
export interface SkillProblem {
  line: number;
  severity: SkillProblemSeverity;
  message: string;
}
