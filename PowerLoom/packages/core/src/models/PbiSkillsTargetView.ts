import type { PbiSkill } from "@powerloom/db";
import type { SkillSummary } from "./SkillSummary";

// What a task shows for a step that changes a PBI's skills: the saved skills, the list the step asks for and the skills a PBI may take.
export interface PbiSkillsTargetView {
  setting: "pbi.skills";
  stepIndex: number;
  adoId: number;
  current: PbiSkill[];
  proposed: PbiSkill[];
  catalog: SkillSummary[];
}
