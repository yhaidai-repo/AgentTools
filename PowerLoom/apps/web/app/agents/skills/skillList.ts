import type { AgentDefinition } from "@agenttools/config";
import { listSkills, readSkill, type SkillSummary } from "@agenttools/runtime/skills";
import { CHARS_PER_TOKEN } from "@/lib/pbiContextSize";
import { estimateTokens, skillParts } from "@/lib/skillParts";
import type { SkillFolder } from "@/models/SkillFolder";
import type { SkillListRow } from "./models/SkillListRow";
import type { SkillUsage } from "./models/SkillUsage";
import { skillAudienceOf } from "./skillAudience";

export const NO_CATEGORY = "Other";

// Every skill a run could load (a name's first folder wins, as in a run), with who uses it, its loads and its cost. An old
// name kept for saved configurations (metadata replaced-by) isn't listed: the skill that replaced it is.
export async function loadSkillRows(folders: SkillFolder[], agents: AgentDefinition[], usage: Map<string, SkillUsage>): Promise<SkillListRow[]> {
  const catalog = await listSkills(folders.map((folder) => folder.path));
  const rows = await Promise.all(catalog.skills.map((skill) => skillRow(skill, folderOf(folders, skill.folder), agents, usage.get(skill.name))));

  return rows.filter((row) => row !== null);
}

async function skillRow(skill: SkillSummary, folder: SkillFolder | undefined, agents: AgentDefinition[], usage: SkillUsage | undefined): Promise<SkillListRow | null> {
  const file = await readSkill([skill.folder], skill.name);
  const parts = skillParts(file?.content ?? "");

  if (parts.replacedBy) {
    return null;
  }

  return {
    name: skill.name,
    description: skill.description,
    folder: skill.folder,
    folderLabel: folder?.label ?? skill.folder,
    folderSource: folder?.source ?? "other",
    category: parts.category ?? NO_CATEGORY,
    audience: skillAudienceOf(parts.audience),
    agents: agents.filter((agent) => agent.skills.includes(skill.name)).map((agent) => agent.id),
    loads: usage?.loads ?? 0,
    lastLoadedAt: usage?.lastLoadedAt ?? null,
    alwaysTokens: estimateTokens(skill.description.length, CHARS_PER_TOKEN),
    onUseTokens: estimateTokens(parts.bodyText.length, CHARS_PER_TOKEN),
  };
}

function folderOf(folders: SkillFolder[], path: string): SkillFolder | undefined {
  return folders.find((folder) => folder.path === path);
}
