import { defineTool } from "../defineTool";
import type { ToolDefinition } from "../models/ToolDefinition";
import { listSkills } from "./listSkills";

// list_skills: the skills other agents could load, for an agent that recommends some (e.g. per work item).
// `isListed` lets the app hide skills that aren't up for recommendation.
export function createListSkillsTool(folders: () => Promise<string[]>, isListed: (name: string) => boolean): ToolDefinition<any> {
  return defineTool({
    name: "list_skills",
    annotations: { readOnly: true },
    description: "List the skills you may recommend for later runs (name and description). This run loads only the skills use_skill names.",
    input: {},
    handler: async () => {
      const catalog = await listSkills(await folders());
      const lines = catalog.skills.filter((skill) => isListed(skill.name)).map((skill) => `- ${skill.name}: ${skill.description}`);

      return { text: lines.join("\n") || "No skills available." };
    },
  });
}
