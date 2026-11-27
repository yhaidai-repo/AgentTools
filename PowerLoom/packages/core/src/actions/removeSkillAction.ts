import { z } from "zod";
import type { Action } from "../models/Action";
import type { ActionContext } from "../models/ActionContext";
import type { RemovedSkill } from "../models/RemovedSkill";

// A skill an agent names would fail that agent's next run, so it is taken off the agents first. PowerLoom keeps the
// SKILL.md as a revision and moves the folder to its folder's .trash; a skill PowerLoom ships can't be removed.
export const removeSkillAction: Action<{ name: string; hash: string }, RemovedSkill> = {
  name: "skill.remove",
  effect: "destructive",
  description: "Remove a skill from its folder (PowerLoom's own, or the user's): the whole folder moves to that folder's .trash, the SKILL.md stays as a revision. Refused while an agent uses it, for a skill PowerLoom ships, and when the skill changed since skill_get gave the hash. Ask the user first.",
  input: z.object({
    name: z.string().trim().min(1).describe("The skill's name (skill_list)"),
    hash: z.string().trim().min(1).describe("The hash from skill_get of the text being removed"),
  }),
  async run(context, input) {
    const users = await agentsUsing(context, input.name);

    if (users.length > 0) {
      return { ok: false, error: `${users.join(", ")} use${users.length === 1 ? "s" : ""} ${input.name}; take it off ${users.length === 1 ? "that agent" : "those agents"} first.` };
    }

    return context.powerloom.removeSkill(input.name, input.hash);
  },
};

async function agentsUsing(context: ActionContext, name: string): Promise<string[]> {
  const agents = (await context.agents?.list()) ?? [];

  return agents.filter((agent) => agent.skills.includes(name)).map((agent) => agent.label);
}
