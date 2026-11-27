import type { SkillSummary } from "../models/SkillSummary";
import { listSkills } from "./listSkills";
import { readSkill } from "./skillFiles";

// What a host answers about its skill folders: the names agents may load, every skill's summary, and one skill's
// SKILL.md with whether the host may edit it. Shaped for PowerLoom's SkillCatalog (its skill.list and skill.get
// commands) without depending on it. The folders are read per call, so a host's folder setting applies at once.
export interface HostSkillCatalog {
  names(): Promise<string[]>;
  summaries(): Promise<SkillSummary[]>;
  read(name: string): Promise<{ name: string; folder: string; editable: boolean; content: string } | null>;
}

export function skillCatalogOf(folders: () => Promise<string[]>, isEditable: (folder: string) => boolean): HostSkillCatalog {
  return {
    names: async () => (await listSkills(await folders())).skills.map((skill) => skill.name),
    summaries: async () => (await listSkills(await folders())).skills,
    read: async (name) => {
      const file = await readSkill(await folders(), name);

      return file ? { name: file.name, folder: file.folder, editable: isEditable(file.folder), content: file.content } : null;
    },
  };
}
