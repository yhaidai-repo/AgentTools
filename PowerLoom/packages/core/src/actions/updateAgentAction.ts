import { actionSwitches, agentColorSchema, validateAgent, type AgentDefinition } from "@agenttools/config";
import { z } from "zod";
import { AGENT_DESCRIPTION_MAX } from "../agents/agentText";
import { TASK_TYPE_PATTERN } from "../tasks/customTaskTypes";
import { ownedGrantProblems, ownedGrants } from "../agents/ownedIntegrations";
import { reservePromptVersion } from "../agents/promptVersions";
import { withPromptVersion } from "../agents/promptVersioning";
import { withModelProvider } from "../agents/modelProvider";
import { serializeAgentEdit } from "../agents/serializeAgentEdit";
import type { Action } from "../models/Action";
import type { ActionContext } from "../models/ActionContext";
import type { AgentAmendment } from "../models/AgentAmendment";
import type { Outcome } from "../models/Outcome";
import type { UpdateAgentInput } from "../models/UpdateAgentInput";

const CRON = /^(\S+\s+){4}\S+$/;

function isTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });

    return true;
  } catch {
    return false;
  }
}
const AGENT_ID = /^[a-z][a-z0-9-]*$/;
// A built-in task type or a new one the agent brings (user decision 2026-10-24).
const TASK_TYPE = z.string().trim().regex(TASK_TYPE_PATTERN, "a task type: lower-case letters, digits and dashes");

const input = z.object({
  id: z.string().trim().min(1).describe("The agent's id, e.g. better-research (agent_list)"),
  label: z.string().trim().min(1).max(80).optional().describe("The agent's name on the Agents page"),
  description: z.string().trim().max(AGENT_DESCRIPTION_MAX).optional().describe("The one-line description for the Agents page"),
  enabled: z.boolean().optional().describe("Whether the agent runs"),
  color: agentColorSchema.nullable().optional().describe("The colour the agent is drawn in (#rrggbb), or null to go back to the colour of its position in the list"),
  schedule: z.string().trim().regex(CRON, "cron needs 5 fields").nullable().optional().describe("A cron (5 fields), or null for manual runs only"),
  scheduleTimeZone: z.string().trim().min(1).refine(isTimeZone, "an IANA time zone such as Asia/Bangkok").nullable().optional().describe("The IANA time zone the cron is read in (Asia/Bangkok), or null for the default (UTC; the vault review: the zone of the vaults)"),
  model: z.object({ provider: z.string().min(1), model: z.string().min(1), effort: z.enum(["low", "medium", "high", "xhigh", "max"]).optional() }).optional().describe("The provider, model and optional effort"),
  limits: z.object({ maxTurns: z.number().int().min(1), timeoutMinutes: z.number().int().min(1) }).optional().describe("Most turns and minutes of a run"),
  budgets: z.object({ perRunUsd: z.number().min(0), dailyUsd: z.number().min(0) }).optional().describe("Most dollars per run and per day"),
  webAccess: z.boolean().optional().describe("Whether the agent may use the web"),
  grants: z.array(z.string().trim().min(1)).optional().describe("The integrations switched on (keys as agent_get lists them); every other one goes off"),
  skills: z.array(z.string().trim().min(1)).optional().describe("The skills the agent may load (existing names)"),
  options: z.record(z.string(), z.number()).optional().describe("Option values, merged over the current ones (keys as agent_get lists them)"),
  canAssign: z.array(TASK_TYPE).optional().describe("The task types the agent may hand on"),
  canStartAgents: z.array(z.string().trim().regex(AGENT_ID, "an agent id")).optional().describe("The agents this agent may start live sessions with (start_agent, send_to_agent, agent_status, stop_agent)"),
  handles: z.array(TASK_TYPE).optional().describe("The task types the agent takes"),
  waitFor: z.array(z.string().trim().min(1)).optional().describe("What the agent waits for before it starts"),
  prompt: z.string().optional().describe("The whole prompt; a text equal to the shipped file puts the agent back on the file"),
});

// The Config page's save as a command (stage 2 of the powerloom-mcp design, 2026-10-24): only the fields given
// change, AgentConfig validates the whole definition, and a changed prompt is a new stored version.
export const updateAgentAction: Action<UpdateAgentInput, { id: string; promptVersion: number; enabled: boolean; changed: string[] }> = {
  name: "agent.update",
  description: "Change an existing agent's Config: label, description, enabled, colour (#rrggbb, or null for the colour of its position), cron schedule, model, limits, budgets, web access, grants (integration keys), skills, options, task types it takes or hands on, what it waits for, and its prompt (every edit is a new stored version; the shipped file's text puts it back on the file). Only the fields given change. Read it with agent_get first. Change only what the user asked for and show the new values before calling, as the Config page's form does.",
  input,
  run: (context, input) => saveAgentUpdate(context, input),
};

/** agent.update's save, with a caller's amendment (the Config page's grants of user actions) in the same checked write. */
export async function saveAgentUpdate(context: ActionContext, input: UpdateAgentInput, amend?: AgentAmendment) {
  const agents = context.agents;

  if (!agents) {
    return { ok: false as const, error: "Agents can't be changed from here (no agent store)." };
  }

  return serializeAgentEdit(agents, input.id, async () => {
    for (let attempt = 0; attempt < 8; attempt++) {
      const result = await update(context, input, amend);
      if (result !== null) return result;
    }
    return { ok: false as const, error: "The agent changed repeatedly while saving; read it again and retry." };
  });
}

// A conflicting save retries the patch against the latest definition, preserving fields this call did not edit.
async function update(context: ActionContext, input: UpdateAgentInput, amend?: AgentAmendment) {
  const prepared = await prepareAgentUpdate(context, input, undefined, amend);
  if (!prepared.ok) return prepared;
  const { current, next } = prepared.value;
  const saved = await save(context, current, next);
  if (!saved.ok) return saved;
  if (!saved.value) return null;
  return { ok: true as const, value: { id: next.id, promptVersion: next.promptVersion ?? 0, enabled: next.enabled, changed: changedFields(input) } };
}

// No history reservation or definition write until the combined form has validated both parts.
export async function prepareAgentUpdate(context: ActionContext, input: UpdateAgentInput, pendingSkill?: string, amend: AgentAmendment = (agent) => agent): Promise<Outcome<{ current: AgentDefinition; next: AgentDefinition }>> {
  const current = await context.agents?.get(input.id);
  if (!current) {
    return { ok: false as const, error: `No agent ${input.id} (agent.list names them).` };
  }

  const problems = await inputProblems(context, current, input, pendingSkill);

  if (problems.length > 0) {
    return { ok: false as const, error: problems.join(" ") };
  }

  const checked = validateAgent(await withPromptVersion(amend(applyChanges(current, input)), current));

  if (!checked.ok) {
    return { ok: false as const, error: checked.errors.join("; ") };
  }

  return { ok: true, value: { current, next: checked.value } };
}

async function inputProblems(context: ActionContext, current: AgentDefinition, input: UpdateAgentInput, pendingSkill?: string): Promise<string[]> {
  const known = [...await context.skills.names(), ...(pendingSkill ? [pendingSkill] : [])];
  const unknownSkills = (input.skills ?? []).filter((skill) => !known.includes(skill));
  const offered = (current.integrationSpecs ?? []).map((spec) => spec.key);
  const owned = await ownedGrants(context.agents!, current.id, input.grants ?? []);
  const unknownGrants = (input.grants ?? []).filter((grant) => !offered.includes(grant) && !owned.has(grant));
  const declared = current.optionSpecs.map((spec) => spec.key);
  const unknownOptions = Object.keys(input.options ?? {}).filter((key) => !declared.includes(key));

  return [
    ...(unknownSkills.length > 0 ? [`Unknown skills: ${unknownSkills.join(", ")} (known: ${known.join(", ")}).`] : []),
    ...ownedGrantProblems(owned),
    ...(unknownGrants.length > 0 ? [`Unknown grants: ${unknownGrants.join(", ")} (offered: ${offered.join(", ")}).`] : []),
    ...(unknownOptions.length > 0 ? [`Unknown options: ${unknownOptions.join(", ")} (declared: ${declared.join(", ")}).`] : []),
  ];
}

// The fields given replace the current ones; options merge.
function applyChanges(current: AgentDefinition, input: UpdateAgentInput): AgentDefinition {
  const integrations = input.grants === undefined ? current.capabilities.integrations : integrationsGranted(current, input.grants);

  return {
    ...current,
    label: input.label ?? current.label,
    description: input.description ?? current.description,
    enabled: input.enabled ?? current.enabled,
    color: colorAfter(current.color, input.color),
    schedule: input.schedule === undefined ? current.schedule : input.schedule,
    ...(input.scheduleTimeZone === undefined ? (current.scheduleTimeZone === undefined ? {} : { scheduleTimeZone: current.scheduleTimeZone }) : { scheduleTimeZone: input.scheduleTimeZone }),
    model: input.model ? withModelProvider(input.model) : current.model,
    limits: input.limits ?? current.limits,
    budgets: input.budgets ?? current.budgets,
    capabilities: { ...current.capabilities, webAccess: input.webAccess ?? current.capabilities.webAccess, integrations },
    skills: input.skills ?? current.skills,
    options: { ...current.options, ...(input.options ?? {}) },
    canAssign: input.canAssign ?? current.canAssign,
    canStartAgents: input.canStartAgents ?? current.canStartAgents ?? [],
    handles: input.handles ?? current.handles,
    waitFor: input.waitFor ?? current.waitFor,
    prompt: input.prompt ?? current.prompt ?? "",
  };
}

// Grants rewrite every declared integration switch. The user actions' stay: only a person grants one, on the Config page.
function integrationsGranted(current: AgentDefinition, grants: string[]): Record<string, boolean> {
  const declared = (current.integrationSpecs ?? []).map((spec) => [spec.key, spec.owner !== undefined || grants.includes(spec.key)]);

  return { ...Object.fromEntries(declared), ...actionSwitches(current.capabilities) };
}

// A colour given is set, null clears it (Auto), and none given keeps the current one.
function colorAfter(current: string | undefined, given: string | null | undefined): string | undefined {
  if (given === undefined) {
    return current;
  }

  return given ?? undefined;
}

async function save(context: ActionContext, current: AgentDefinition, next: AgentDefinition): Promise<Outcome<boolean>> {
  if (next.promptVersion !== (current.promptVersion ?? 0)) {
    const history = await reservePromptVersion(context.db, context.powerloom, next.id, current.promptVersion ?? 0, next.prompt ?? "");
    if (!history.ok) return history;
    next.promptVersion = history.value;
  }

  if (context.agents!.saveIfUnchanged) return { ok: true, value: await context.agents!.saveIfUnchanged(current, next) };
  await context.agents!.save(next);
  return { ok: true, value: true };
}

function changedFields(input: UpdateAgentInput): string[] {
  return Object.keys(input).filter((key) => key !== "id" && input[key as keyof UpdateAgentInput] !== undefined);
}
