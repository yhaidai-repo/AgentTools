import { z } from "zod";
import { ACTION_GRANT_KEY, hasActionGrant } from "./actionGrants";
import type { AgentDefinition } from "./models/AgentDefinition";
import type { AgentOptionSpec } from "./models/AgentOptionSpec";
import type { AgentOptionValue } from "./models/AgentOptionValue";
import type { AgentsGlobal } from "./models/AgentsGlobal";
import type { ValidationResult } from "./models/ValidationResult";

const CRON = /^(\S+\s+){4}\S+$/;
// Shared with the agent commands, so every way in accepts the same colours.
export const agentColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, "a colour as #rrggbb");

// Shared by every store and client, so all of them accept and reject the same input.
export const agentDefinitionSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/, "lower-case id, e.g. refinement"),
  label: z.string().min(1),
  description: z.string(),
  enabled: z.boolean(),
  color: agentColorSchema.optional(),
  schedule: z.string().regex(CRON, "cron needs 5 fields").nullable(),
  model: z.object({
    provider: z.string().min(1),
    model: z.string().min(1),
    effort: z.enum(["low", "medium", "high", "xhigh", "max"]).optional(),
  }),
  limits: z.object({
    maxTurns: z.number().int().positive(),
    timeoutMinutes: z.number().int().positive(),
  }),
  budgets: z.object({
    perRunUsd: z.number().nonnegative(),
    dailyUsd: z.number().nonnegative(),
  }),
  capabilities: z.object({
    webAccess: z.boolean(),
    integrations: z.record(z.string(), z.boolean()).default({}),
    actionGrants: z.record(z.string().regex(ACTION_GRANT_KEY, "a user action's key: action:<vault>/<name>"), z.string().min(1)).optional(),
    vaultAccess: z.record(z.string().min(1), z.array(z.string().min(1))).optional(),
    readCode: z.boolean().optional(),
    editCode: z.boolean().optional(),
    shell: z.boolean().optional(),
    subAgents: z.boolean().optional(),
  }),
  skills: z.array(z.string().min(1)),
  // The agent's own instructions (user decision 2026-10-22); empty = the prompt file shipped with the code, if any.
  prompt: z.string().default(""),
  // The stored prompt's version: every edit is a new one (user decision 2026-10-23); 0 while the prompt file applies.
  promptVersion: z.number().int().nonnegative().default(0),
  // builtin: shipped in code (kept by ensureDefaults, never deleted); user: created in the UI (user decision 2026-10-22).
  origin: z.enum(["builtin", "user"]).default("builtin"),
  options: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
  canAssign: z.array(z.string().regex(/^[a-z][a-z0-9-]*$/, "a task type")).default([]),
  handles: z.array(z.string().regex(/^[a-z][a-z0-9-]*$/, "a task type")).default([]),
  canStartAgents: z.array(z.string().regex(/^[a-z][a-z0-9-]*$/, "an agent id")).default([]),
  waitFor: z.array(z.string().min(1)),
  optionSpecs: z.array(z.object({
    key: z.string().min(1),
    label: z.string().min(1),
    description: z.string(),
    min: z.number(),
    max: z.number(),
    default: z.number().optional(),
    step: z.number().positive().optional(),
    choices: z.array(z.object({ value: z.number(), label: z.string().min(1) })).min(2).optional(),
  })),
  integrationSpecs: z.array(z.object({
    key: z.string().min(1),
    label: z.string().min(1),
    description: z.string(),
    owner: z.string().min(1).optional(),
  })).default([]),
  // Kept through every save: without it the next start would take every shipped value again (see shippedFields).
  shipped: z.object({
    label: z.string(),
    description: z.string(),
    prompt: z.string(),
    skills: z.array(z.string()),
    canAssign: z.array(z.string()),
    handles: z.array(z.string()),
    waitFor: z.array(z.string()),
    note: z.object({ fields: z.array(z.string()), edited: z.array(z.string()).optional(), at: z.string().datetime() }).optional(),
  }).optional(),
}).superRefine(checkOptions).superRefine(checkIntegrations);

export const agentsGlobalSchema = z.object({
  paused: z.boolean(),
  pausedUntil: z.string().datetime().nullable(),
  dailyBudgetUsd: z.number().nonnegative(),
  // Providers whose usage limit is reached, by provider id; their agents wait for `until`, the others run on.
  providerLimits: z.record(z.string(), z.object({ until: z.string().datetime(), reason: z.string(), account: z.string().optional() })).default({}),
  // The shared framework as edited in Settings; empty = the file shipped with the code. Every edit is a new version.
  framework: z.string().default(""),
  frameworkVersion: z.number().int().nonnegative().default(0),
  shippedFramework: z.string().optional(),
  frameworkReplacedAt: z.string().datetime().optional(),
});

// An option the code doesn't read would be saved and silently ignored, so it is rejected instead.
function checkOptions(agent: Pick<AgentDefinition, "options" | "optionSpecs">, context: z.RefinementCtx): void {
  const specs = new Map(agent.optionSpecs.map((spec) => [spec.key, spec]));
  const problems = Object.entries(agent.options).map(([key, value]) => ({ key, message: optionProblem(specs.get(key), value) }));

  problems
    .filter((problem) => problem.message !== null)
    .forEach((problem) => context.addIssue({ code: "custom", path: ["options", problem.key], message: problem.message! }));
}

// Same reason: an integration the host doesn't offer would be switched on and silently do nothing.
function checkIntegrations(agent: Pick<AgentDefinition, "capabilities" | "integrationSpecs">, context: z.RefinementCtx): void {
  const declared = new Set(agent.integrationSpecs.map((spec) => spec.key));

  Object.keys(agent.capabilities.integrations)
    .filter((key) => !declared.has(key) && !hasActionGrant(agent.capabilities, key))
    .forEach((key) => context.addIssue({ code: "custom", path: ["capabilities", "integrations", key], message: "unknown integration: the host doesn't offer it" }));
}

function optionProblem(spec: AgentOptionSpec | undefined, value: AgentOptionValue): string | null {
  if (!spec) {
    return "unknown option: the agent doesn't read it";
  }

  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "must be a number";
  }

  if (spec.choices) {
    return choiceProblem(spec, value);
  }

  return value < spec.min || value > spec.max ? `must be between ${spec.min} and ${spec.max}` : null;
}

function choiceProblem(spec: AgentOptionSpec, value: number): string | null {
  const allowed = spec.choices!.map((choice) => choice.value);

  return allowed.includes(value) ? null : `must be one of ${allowed.join(", ")}`;
}

export function validateAgent(input: unknown): ValidationResult<AgentDefinition> {
  return toResult(agentDefinitionSchema.safeParse(input));
}

export function validateGlobal(input: unknown): ValidationResult<AgentsGlobal> {
  return toResult(agentsGlobalSchema.safeParse(input));
}

function toResult<T>(parsed: z.ZodSafeParseResult<T>): ValidationResult<T> {
  if (parsed.success) {
    return { ok: true, value: parsed.data };
  }

  return { ok: false, errors: parsed.error.issues.map((issue) => `${issue.path.join(".") || "value"}: ${issue.message}`) };
}
