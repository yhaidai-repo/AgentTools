import type { AgentDefinition } from "@agenttools/config";
import { z } from "zod";
import { isRecommendableSkill } from "../pbiSkills";
import type { Action } from "../models/Action";
import type { RunSkills } from "../models/RunSkills";
import type { SkillListEntry } from "../models/SkillListEntry";
import type { SkillSummary } from "../models/SkillSummary";

// The skills agents may load, from the caller's skill folders, with the agents whose definition lists each one. A run's
// agent gets the ones it may recommend for later runs, as lines.
export const listSkillsAction: Action<Record<string, never>, SkillListEntry[] | { text: string }> = {
  name: "skill.list",
  effect: "read",
  description: "List the skills agents may load: name, the description agents choose it by, the folder it lives in, and the agents whose definition lists it (PBIs may add a skill to other runs). Pass a name to skill_get for its content.",
  input: z.object({}),
  inRun: {
    description: "List the skills you may recommend for later runs (name and description). This run loads only the skills skill_get names.",
    input: z.object({}),
  },
  async run(context) {
    if (context.callingRun) {
      return { ok: true, value: { text: await recommendableLines(context.callingRun.skills) } };
    }

    const summaries = await context.skills.summaries?.();

    if (!summaries) {
      return { ok: false, error: "Skills can't be listed from here (the skill catalog has no summaries)." };
    }

    const agents = (await context.agents?.list()) ?? [];

    return { ok: true, value: summaries.map((skill) => withUsers(skill, agents)) };
  },
};

async function recommendableLines(skills: RunSkills): Promise<string> {
  const summaries = await skills.summaries();
  const lines = summaries.filter((skill) => isRecommendableSkill(skill.name)).map((skill) => `- ${skill.name}: ${skill.description}`);

  return lines.join("\n") || "No skills available.";
}

function withUsers(skill: SkillSummary, agents: AgentDefinition[]): SkillListEntry {
  const users = agents.filter((agent) => agent.skills.includes(skill.name)).map((agent) => ({ id: agent.id, label: agent.label }));

  return { ...skill, usedBy: users };
}
