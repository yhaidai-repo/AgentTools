import type { SkillSource } from "@/models/SkillSource";
import type { SkillAudience } from "./SkillAudience";

// One line of the Skills tab.
export interface SkillListRow {
  name: string;
  description: string;
  /** The folder's path inside the containers. */
  folder: string;
  folderLabel: string;
  folderSource: SkillSource;
  category: string;
  audience: SkillAudience;
  /** The ids of the enabled agents that list it. */
  holders: string[];
  /** The ids of the enabled agents that loaded it in the period without listing it. */
  loaders: string[];
  loads: number;
  lastLoadedAt: Date | null;
  alwaysTokens: number;
  onUseTokens: number;
}
