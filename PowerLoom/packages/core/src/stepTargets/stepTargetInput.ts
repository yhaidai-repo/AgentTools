import { z } from "zod";
import { SETTING_PAGES } from "./settingPages";

const adoId = z.number().int().positive().describe("The PBI's Azure DevOps id, e.g. 39657");
const agentId = z.string().trim().min(1).describe("The agent's id, e.g. better-refinement");
const names = (what: string) => z.array(z.string().trim().min(1)).default([]).describe(what);
const usd = (what: string) => z.number().min(0).nullable().default(null).describe(`${what}; null or left out keeps it as it is`);

const pbiRepos = z.object({
  setting: z.literal("pbi.repos"),
  adoId,
  add: names("Repo names to add to the PBI's repos"),
  remove: names("Repo names to take off the PBI's repos"),
}).refine((target) => target.add.length + target.remove.length > 0, "pbi.repos needs a repo to add or remove");

const pbiSkills = z.object({
  setting: z.literal("pbi.skills"),
  adoId,
  add: z.array(z.object({ name: z.string().trim().min(1), reason: z.string().trim().min(1).describe("Why the PBI's agents need the skill") })).default([]).describe("Skills to add to the PBI's skills, each with its reason"),
  remove: names("Skill names to take off the PBI's skills"),
}).refine((target) => target.add.length + target.remove.length > 0, "pbi.skills needs a skill to add or remove");

const pbiBranch = z.object({
  setting: z.literal("pbi.branch"),
  adoId,
  branch: z.string().trim().min(1).describe("The work branch's name, e.g. feature/39657-short-title"),
  base: z.string().trim().min(1).nullable().default(null).describe("The branch to start from; null leaves the base as it is"),
});

const agentOption = z.object({
  setting: z.literal("agent.option"),
  agentId,
  key: z.string().trim().min(1).describe("The option's key as the agent's Config lists it, e.g. maxTasksPerPbi"),
  value: z.number().finite().describe("The value you propose"),
});

const agentBudget = z.object({
  setting: z.literal("agent.budget"),
  agentId,
  perRunUsd: usd("Dollars one run may cost"),
  dailyUsd: usd("Dollars the agent may cost per day"),
}).refine((target) => target.perRunUsd !== null || target.dailyUsd !== null, "agent.budget needs perRunUsd or dailyUsd");

const settingPage = z.object({
  setting: z.literal("page"),
  page: z.enum(SETTING_PAGES).describe("The page to open: agent-config, pbi-repos, pbi-skills, pbi-branch, vault-repos, or a Configuration page"),
  agentId: agentId.optional().describe("With agent-config: the agent"),
  adoId: adoId.optional().describe("With pbi-repos, pbi-skills and pbi-branch: the PBI"),
}).refine(pageHasItsOwner, "page agent-config needs agentId; pbi-repos, pbi-skills and pbi-branch need adoId");

function pageHasItsOwner(target: { page: string; agentId?: string; adoId?: number }): boolean {
  if (target.page === "agent-config") {
    return target.agentId !== undefined;
  }

  return target.page.startsWith("pbi-") ? target.adoId !== undefined : true;
}

// What a person's task step may ask PowerLoom to change (source powerloom); the backend mirrors the settings and their required fields (HumanStepTargets.cs).
export const stepTargetInput = z.discriminatedUnion("setting", [pbiRepos, pbiSkills, pbiBranch, agentOption, agentBudget, settingPage]);
