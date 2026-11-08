import { z } from "zod";
import { APPROVAL_MODES } from "./models/ApprovalMode";
import type { RunConfig } from "./models/RunConfig";

export const DEFAULT_RUN_CONFIG: RunConfig = { approval: "ask", createTasks: null, mustHandOff: [] };

// Every field is optional: what a caller leaves out takes the default.
export const runConfigSchema = z.object({
  approval: z.enum(APPROVAL_MODES).optional().describe("ask: the agent hands off a review with gate approve and what follows waits for it; auto: no review is required (default ask)"),
  createTasks: z.array(z.string().trim().min(1)).optional().describe("The task types the run may create with hand_off and create_task; they replace the agent's own (default: the agent's own); a person can always be asked"),
  mustHandOff: z.array(z.string().trim().min(1)).optional().describe("The task types the run must hand off to itself; it isn't done without them (default none)"),
});

export type RunConfigInput = z.infer<typeof runConfigSchema>;

/** The run config on a task's `data`, with the defaults for what it leaves out; an unreadable one counts as none. */
export function runConfigOf(data: unknown): RunConfig {
  const stored = (data as { runConfig?: unknown } | null)?.runConfig;
  const parsed = runConfigSchema.safeParse(stored);

  return parsed.success ? withDefaults(parsed.data) : DEFAULT_RUN_CONFIG;
}

export function withDefaults(input: RunConfigInput): RunConfig {
  return { approval: input.approval ?? DEFAULT_RUN_CONFIG.approval, createTasks: input.createTasks ?? DEFAULT_RUN_CONFIG.createTasks, mustHandOff: input.mustHandOff ?? DEFAULT_RUN_CONFIG.mustHandOff };
}

/** The task types a run may create: the run config's own when it sets them (a flow node's calls), else the agent's `canAssign`. */
export function assignableTypes(config: RunConfig, canAssign: readonly string[]): string[] {
  return config.createTasks === null ? [...canAssign] : [...config.createTasks];
}
