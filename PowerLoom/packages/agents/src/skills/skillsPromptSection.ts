import type { SkillInfo } from "@agenttools/runtime";
import { actionToolName, getSkillAction } from "@powerloom/core";

// Provider-neutral skills: the prompt lists names and descriptions; the full text loads only on demand.
export function skillsPromptSection(skills: SkillInfo[]): string {
  if (skills.length === 0) {
    return "";
  }

  const lines = skills.map((skill) => `- ${skill.name}: ${skill.description}`);

  return ["## Skills", `Load a skill with \`${actionToolName(getSkillAction.name)}\` when its description fits your task:`, ...lines].join("\n");
}
