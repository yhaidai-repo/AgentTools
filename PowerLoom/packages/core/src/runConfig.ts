import { z } from "zod";
import { APPROVAL_MODES } from "./models/ApprovalMode";
import type { RunConfig } from "./models/RunConfig";

export const DEFAULT_RUN_CONFIG: RunConfig = { approval: "ask", createTasks: null, mustHandOff: [] };

// Every field is optional: what a caller leaves out takes the default.
export const runConfigSchema = z.object({
  approval: z.enum(APPROVAL_MODES).optional().describe("ask: the agent hands off a review with gate approve and what follows waits for it; auto: no review is required, and a question with a suggested default (a recommended option, or a form whose required fields all have a default) goes on with it, unless only the user decides it (default ask)"),
  createTasks: z.array(z.string().trim().min(1)).optional().describe("The task types the run may create with hand_off and task_create; they replace the agent's own (default: the agent's own); a person can always be asked"),
  mustHandOff: z.array(z.string().trim().min(1)).optional().describe("The task types the run must hand off to itself; it isn't done without them (default none)"),
  loop: z.object({ round: z.number().int().min(1), max: z.number().int().min(1), decider: z.boolean() }).nullable().optional().describe("Set by the flow engine for a task of a loop: its round, the loop's maximum rounds and whether its agent decides to go another round"),
});

export type RunConfigInput = z.infer<typeof runConfigSchema>;

/** The run config on a task's `data`, with the defaults for what it leaves out; an unreadable one counts as none. */
export function runConfigOf(data: unknown): RunConfig {
  const stored = (data as { runConfig?: unknown } | null)?.runConfig;
  const parsed = runConfigSchema.safeParse(stored);

  return parsed.success ? withDefaults(parsed.data) : DEFAULT_RUN_CONFIG;
}

export function withDefaults(input: RunConfigInput): RunConfig {
  return { approval: input.approval ?? DEFAULT_RUN_CONFIG.approval, createTasks: input.createTasks ?? DEFAULT_RUN_CONFIG.createTasks, mustHandOff: input.mustHandOff ?? DEFAULT_RUN_CONFIG.mustHandOff, ...(input.loop ? { loop: input.loop } : {}) };
}

/** The task types a run may create: the run config's own when it sets them (a flow node's calls), else the agent's `canAssign`. */
export function assignableTypes(config: RunConfig, canAssign: readonly string[]): string[] {
  return config.createTasks === null ? [...canAssign] : [...config.createTasks];
}
