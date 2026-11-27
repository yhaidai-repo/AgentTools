import type { AgentDefinition } from "@agenttools/config";
import { listSkills, readSkill, type SkillSummary } from "@agenttools/runtime/skills";
import { CHARS_PER_TOKEN } from "@/lib/pbiContextSize";
import { estimateTokens, skillParts } from "@/lib/skillParts";
import type { SkillFolder } from "@/models/SkillFolder";
import type { SkillListRow } from "./models/SkillListRow";
import type { SkillUsage } from "./models/SkillUsage";

export const NO_CATEGORY = "Other";

// Every skill a run could load (a name's first folder wins, as in a run), with who uses it, its loads and its cost.
export async function loadSkillRows(folders: SkillFolder[], agents: AgentDefinition[], usage: Map<string, SkillUsage>): Promise<SkillListRow[]> {
  const catalog = await listSkills(folders.map((folder) => folder.path));

  return Promise.all(catalog.skills.map((skill) => skillRow(skill, agents, usage.get(skill.name))));
}

async function skillRow(skill: SkillSummary, agents: AgentDefinition[], usage: SkillUsage | undefined): Promise<SkillListRow> {
  const file = await readSkill([skill.folder], skill.name);
  const parts = skillParts(file?.content ?? "");

  return {
    name: skill.name,
    description: skill.description,
    folder: skill.folder,
    category: parts.category ?? NO_CATEGORY,
    agents: agents.filter((agent) => agent.skills.includes(skill.name)).map((agent) => agent.id),
    loads: usage?.loads ?? 0,
    lastLoadedAt: usage?.lastLoadedAt ?? null,
    alwaysTokens: estimateTokens(skill.description.length, CHARS_PER_TOKEN),
    onUseTokens: estimateTokens(parts.bodyText.length, CHARS_PER_TOKEN),
  };
}
