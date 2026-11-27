import { dirname } from "node:path";
import { readSkill, type SkillFile } from "@agenttools/runtime/skills";
import type { SkillPageData } from "@/app/agents/skills/models/SkillPageData";
import { getAgentConfig } from "@/lib/agentConfig";
import { CHARS_PER_TOKEN } from "@/lib/pbiContextSize";
import { contentHash, loadRevisions, loadShippedSkill, loadSkillFile } from "@/lib/skillEditing";
import { skillFolders } from "@/lib/skills";
import type { SkillFolder } from "@/models/SkillFolder";
import { listSkillFiles } from "./skillFolderFiles";

// Null when no skill folder has the skill.
export async function loadSkillPage(name: string): Promise<SkillPageData | null> {
  const skill = await loadSkillFile(name);

  if (!skill) {
    return null;
  }

  const folders = await skillFolders();
  const agents = await getAgentConfig().list();
  const files = await listSkillFiles(dirname(skill.path));
  const shadowed = await shadowedLabels(folders, skill);

  return {
    skill,
    folder: folders.find((folder) => folder.path === skill.folder) ?? null,
    usedBy: agents.filter((agent) => agent.skills.includes(skill.name)).map((agent) => agent.label),
    hash: contentHash(skill.content),
    revisions: await loadRevisions(skill.name),
    shipped: await loadShippedSkill(skill.name),
    facts: { folderName: skill.name, files, shadowedLabels: shadowed, charsPerToken: CHARS_PER_TOKEN },
  };
}

// The later folders that hold a skill of this name: runs never reach their copy.
async function shadowedLabels(folders: SkillFolder[], skill: SkillFile): Promise<string[]> {
  const later = folders.slice(folders.findIndex((folder) => folder.path === skill.folder) + 1);
  const labels = await Promise.all(later.map(async (folder) => ((await readSkill([folder.path], skill.name)) ? folder.label : null)));

  return labels.filter((label) => label !== null);
}
