import type { SkillFile } from "@agenttools/runtime/skills";
import type { ShippedSkill, SkillRevision } from "@powerloom/core";
import type { SkillFolder } from "@/models/SkillFolder";
import type { SkillFacts } from "./SkillFacts";

// Everything a skill's page shows.
export interface SkillPageData {
  skill: SkillFile;
  folder: SkillFolder | null;
  /** The labels of the agents that use it. */
  usedBy: string[];
  hash: string;
  revisions: SkillRevision[];
  shipped: ShippedSkill | null;
  facts: SkillFacts;
}
