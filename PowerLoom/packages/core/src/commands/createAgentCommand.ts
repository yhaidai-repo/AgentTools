import { agentColorSchema, validateAgent, type AgentDefinition } from "@agenttools/config";
import { z } from "zod";
import { AGENT_DESCRIPTION_MAX } from "../agents/agentText";
import { reservePromptVersion } from "../agents/promptVersions";
import { TASK_TYPE_PATTERN } from "../tasks/customTaskTypes";
import { newAgentTemplate } from "../agents/newAgentTemplate";
import { ownedGrantProblems, ownedGrants } from "../agents/ownedIntegrations";
import { withModelProvider } from "../agents/modelProvider";
import type { Command } from "../models/Command";
import type { CommandContext } from "../models/CommandContext";
import type { CreateAgentInput } from "../models/CreateAgentInput";
import type { Outcome } from "../models/Outcome";

const AGENT_ID = /^[a-z][a-z0-9-]*$/;
const CRON = /^(\S+\s+){4}\S+$/;
// A built-in task type or a new one the agent brings (user decision 2026-10-24).
const TASK_TYPE = z.string().trim().regex(TASK_TYPE_PATTERN, "a task type: lower-case letters, digits and dashes");

// An agent made from a description (user decision 2026-10-23): its prompt, skills and task types on the template's
// defaults, saved disabled unless asked otherwise; it runs on the generic executor. The caller has asked the user what the
// agent is for before; this command validates and saves.
export const createAgentCommand: Command<CreateAgentInput, { id: string; promptVersion: number; enabled: boolean }> = {
  name: "agent.create",
  description: "Create a PowerLoom agent that runs on the generic executor: id, label, the one-line description for the Agents page, its prompt ({{framework}} inserts the shared framework; {{team}} and {{agent}} are filled per run), the task types it takes, the skills it may load (existing names; make one with skill_create first), the task types it may hand on, its grants (integration keys such as readRepos, readSql; an agent-specific output tool belongs to its system agent and can't be granted), and optionally a colour (#rrggbb), model, limits, budgets, a cron schedule and enabled. Ask first what the agent's goal is, what it reads, what it produces, and which tasks it should take.",
  input: z.object({
    id: z.string().trim().regex(AGENT_ID, "lower-case letters, digits and dashes").max(60).describe("The agent's id: lower-case letters, digits and dashes"),
    label: z.string().trim().min(1).max(80).describe("The agent's name on the Agents page"),
    description: z.string().trim().max(AGENT_DESCRIPTION_MAX).default("").describe("The one-line description for the Agents page"),
    color: agentColorSchema.optional().describe("The colour the agent is drawn in (#rrggbb); left out, it takes the colour of its position in the list"),
    prompt: z.string().trim().min(20).describe("The agent's prompt; {{framework}} inserts the shared framework, {{team}} and {{agent}} are filled per run"),
    handles: z.array(TASK_TYPE).min(1).describe("The task types the agent takes"),
    skills: z.array(z.string().trim().min(1)).default([]).describe("The skills the agent may load (existing names; skill_create first for a new one)"),
    canAssign: z.array(TASK_TYPE).default([]).describe("The task types the agent may hand on"),
    waitFor: z.array(z.string().trim().min(1)).default([]).describe("What the agent waits for before it starts"),
    grants: z.array(z.string().trim().min(1)).default([]).describe("The integration keys switched on, e.g. readRepos, readSql"),
    webAccess: z.boolean().default(false).describe("Whether the agent may use the web (default off)"),
    model: z.object({ provider: z.string().min(1), model: z.string().min(1), effort: z.enum(["low", "medium", "high", "xhigh", "max"]).optional() }).nullable().default(null).describe("The provider, model and optional effort; null takes the template's"),
    limits: z.object({ maxTurns: z.number().int().min(1), timeoutMinutes: z.number().int().min(1) }).nullable().default(null).describe("Most turns and minutes of a run; null takes the template's"),
    budgets: z.object({ perRunUsd: z.number().min(0), dailyUsd: z.number().min(0) }).nullable().default(null).describe("Most dollars per run and per day; null takes the template's"),
    schedule: z.string().trim().regex(CRON, "cron needs 5 fields").nullable().default(null).describe("A cron (5 fields), or null for manual runs only"),
    enabled: z.boolean().default(false).describe("Whether the agent runs (default off)"),
    options: z.record(z.string(), z.number()).default({}).describe("Option values, merged over the template's"),
  }),
  async run(context, input) {
    const prepared = await prepareAgentCreation(context, input);
    if (!prepared.ok) return prepared;
    const history = await reservePromptVersion(context.db, context.powerloom, input.id, 0, prepared.value.prompt ?? "");
    if (!history.ok) return history;
    prepared.value.promptVersion = history.value;
    await context.agents!.save(prepared.value);
    return { ok: true, value: { id: input.id, promptVersion: history.value, enabled: input.enabled } };
  },
};

// Side-effect-free preflight shared by the combined agent/skill form and the command's final save.
export async function prepareAgentCreation(context: CommandContext, input: CreateAgentInput, pendingSkill?: string): Promise<Outcome<AgentDefinition>> {
    const agents = context.agents;
    if (!agents) {
      return { ok: false, error: "Agents can't be created from here (no agent store)." };
    }

    if (await agents.get(input.id)) {
      return { ok: false, error: `An agent with the id "${input.id}" exists.` };
    }

    const problems = await inputProblems(context, input, pendingSkill);

    if (problems.length > 0) {
      return { ok: false, error: problems.join(" ") };
    }

    const definition = await buildDefinition(agents, input);
    const checked = validateAgent(definition);

    if (!checked.ok) {
      return { ok: false, error: checked.errors.join("; ") };
    }

    return { ok: true, value: checked.value };
}

async function inputProblems(context: CommandContext, input: CreateAgentInput, pendingSkill?: string): Promise<string[]> {
  const known = [...await context.skills.names(), ...(pendingSkill ? [pendingSkill] : [])];
  const unknownSkills = input.skills.filter((skill) => !known.includes(skill));
  const template = await newAgentTemplate(context.agents!, input.id);
  const offered = (template.integrationSpecs ?? []).map((spec) => spec.key);
  const owned = await ownedGrants(context.agents!, input.id, input.grants);
  const unknownGrants = input.grants.filter((grant) => !offered.includes(grant) && !owned.has(grant));

  return [
    ...(unknownSkills.length > 0 ? [`Unknown skills: ${unknownSkills.join(", ")} (known: ${known.join(", ")}).`] : []),
    ...ownedGrantProblems(owned),
    ...(unknownGrants.length > 0 ? [`Unknown grants: ${unknownGrants.join(", ")} (offered: ${offered.join(", ")}).`] : []),
  ];
}

async function buildDefinition(agents: NonNullable<CommandContext["agents"]>, input: CreateAgentInput): Promise<AgentDefinition> {
  const template = await newAgentTemplate(agents, input.id);
  const integrations = Object.fromEntries(Object.keys(template.capabilities.integrations ?? {}).map((key) => [key, input.grants.includes(key)]));

  return {
    ...template,
    label: input.label,
    description: input.description,
    ...(input.color === undefined ? {} : { color: input.color }),
    enabled: input.enabled,
    schedule: input.schedule,
    model: input.model ? withModelProvider(input.model) : template.model,
    limits: input.limits ?? template.limits,
    budgets: input.budgets ?? template.budgets,
    capabilities: { webAccess: input.webAccess, integrations },
    skills: input.skills,
    prompt: input.prompt.replace(/\r\n/g, "\n"),
    promptVersion: 1,
    canAssign: input.canAssign,
    waitFor: input.waitFor,
    handles: input.handles,
    options: { ...template.options, ...input.options },
  };
}

export type CreateAgentOutcome = Outcome<{ id: string; promptVersion: number; enabled: boolean }>;
