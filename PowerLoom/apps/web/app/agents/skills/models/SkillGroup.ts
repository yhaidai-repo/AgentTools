import type { SkillAudience } from "./SkillAudience";
import type { SkillListRow } from "./SkillListRow";

// The Skills tab's skills for one audience.
export interface SkillGroup {
  audience: SkillAudience;
  label: string;
  /** What the group holds, beside its name. */
  note: string;
  /** The band's CSS colour. */
  color: string;
  /** Whether a row shows its category: not in the playbooks band, whose Agents column already says whose they are. */
  showsCategory: boolean;
  rows: SkillListRow[];
}
