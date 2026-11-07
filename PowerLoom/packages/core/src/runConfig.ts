import { z } from "zod";
import { APPROVAL_MODES } from "./models/ApprovalMode";
import { NEXT_STEPS } from "./models/NextStep";
import type { RunConfig } from "./models/RunConfig";

export const DEFAULT_RUN_CONFIG: RunConfig = { approval: "ask", createTasks: null, nextStep: "agent" };

// Every field is optional: what a caller leaves out takes the default.
export const runConfigSchema = z.object({
  approval: z.enum(APPROVAL_MODES).optional().describe("ask: the agent hands off a review with gate approve and what follows waits for it; auto: no review is required (default ask)"),
  createTasks: z.array(z.string().trim().min(1)).optional().describe("The task types the run may create with hand_off and create_task (default: the agent's own); a person can always be asked"),
  nextStep: z.enum(NEXT_STEPS).optional().describe("agent: the run must create the next task; flow: something else does (default agent)"),
});

export type RunConfigInput = z.infer<typeof runConfigSchema>;

/** The run config on a task's `data`, with the defaults for what it leaves out; an unreadable one counts as none. */
export function runConfigOf(data: unknown): RunConfig {
  const stored = (data as { runConfig?: unknown } | null)?.runConfig;
  const parsed = runConfigSchema.safeParse(stored);

  return parsed.success ? withDefaults(parsed.data) : DEFAULT_RUN_CONFIG;
}

export function withDefaults(input: RunConfigInput): RunConfig {
  return { approval: input.approval ?? DEFAULT_RUN_CONFIG.approval, createTasks: input.createTasks ?? DEFAULT_RUN_CONFIG.createTasks, nextStep: input.nextStep ?? DEFAULT_RUN_CONFIG.nextStep };
}

/** The task types a run may create among the ones its agent's config allows. */
export function assignableTypes(config: RunConfig, canAssign: readonly string[]): string[] {
  const allowed = config.createTasks;

  return allowed === null ? [...canAssign] : canAssign.filter((type) => allowed.includes(type));
}
