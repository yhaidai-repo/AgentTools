import { z } from "zod";
import type { Action } from "../models/Action";
import type { ActionContext } from "../models/ActionContext";
import type { Outcome } from "../models/Outcome";
import { demonstrationTaskDescription, type DemonstrationInput } from "../demonstrations/taskInput";
import { testSuiteTaskDescription } from "../testSuite/taskInput";
import type { TestSuiteInput } from "../models/TestSuiteInput";
import { runConfigSchema, type RunConfigInput } from "../runConfig";
import { RUN_MODEL_EFFORTS, unlistedModelProblem } from "../runModel";
import type { RunModelEffort } from "../models/RunModelEffort";
import { vaultInput } from "./inputs";
import { mapOutcome } from "./mapOutcome";
import { taskFields } from "./taskFields";
import { taskPriority } from "./taskPriority";

interface CreateTaskInput {
  vault: string;
  type: string;
  title: string;
  description: string;
  pbi: string | null;
  repos: string[];
  demonstration: DemonstrationInput | null;
  testSuite: TestSuiteInput | null;
  runConfig: RunConfigInput | null;
  model: string | null;
  effort: RunModelEffort | null;
  pcCheckout: string | null;
  priority: number | null;
  cron: string | null;
  enabled: boolean;
  flowId: string | null;
}

interface CreatedTaskOrSchedule {
  taskId: string | null;
  pbiId: number | null;
  scheduleId: number | null;
  message: string;
}

// The Tasks page's New task: one task now, or with a cron a schedule by task type (user decision 2026-10-14). An agent
// run's own call takes other fields and is noted for the run's commit instead (agents' stagedTaskCreation).
export const createTaskAction: Action<CreateTaskInput, CreatedTaskOrSchedule> = {
  name: "task.create",
  description: "Create a task for any agent taking its type (the Tasks page's New task), or with a cron a schedule that creates it on each tick (none while the last one still waits). PowerLoom checks it against its type (PBI, repos). Ask the user for the type (offer the types this tool lists), the one-line title, one short instruction (what to do; a task has no acceptance criteria, the PBI's are the only ones), and the PBI where the type needs one, and for a demonstration its inputs (demonstration) and the flows to show; never invent them. Show the user the task before creating it.",
  input: z.object({
    vault: vaultInput,
    ...taskFields,
    pbi: taskFields.pbi.describe(`${taskFields.pbi.description}; a review reviews the work branch of the PBI it names, or the branch of its pcCheckout when it names none (then give repos too)`),
    runConfig: runConfigSchema.nullable().default(null).describe("Optional, a task now only: what the run may create and whether it waits for approval. approval ask (default): the planning agent hands a review to a person and implementation waits for it; auto: no review, and a question with a suggested default goes on with it. createTasks: the task types it may create, replacing the agent's own (a person can always be asked). mustHandOff: the task types the run must hand off to itself. Leave it out for a plain task"),
    model: z.string().trim().min(1).nullable().default(null).describe("Optional, a task now only: the model its runs use instead of the agent's own, one of the catalog's (Claude or Codex, any agent). Leave it out to use the agent's model"),
    effort: z.enum(RUN_MODEL_EFFORTS).nullable().default(null).describe("Optional, with model: low, medium, high, xhigh or max; left out, the agent's own effort only when the model is the agent's own, else the SDK's default"),
    pcCheckout: z.string().trim().min(1).nullable().default(null).describe("Optional, a task now only: the Windows path of a checkout on this PC under the repos folder (a main checkout or a git worktree, e.g. D:\\Projects\\Repo\\.claude\\worktrees\\branch), whose branch and uncommitted edits the review and autotest agents read read-only when the agent's Config ticks \"Read PC checkouts\". Never invent it: ask the user. Leave it out otherwise"),
    priority: taskPriority.nullable().default(null).describe("Optional, a task now only: 1 (highest) to 5; agents start tasks with a priority before tasks without one. Never invent it. Leave it out for none"),
    cron: z.string().trim().min(1).nullable().default(null).describe("Optional cron, e.g. 0 7 * * 1: a schedule instead of one task now; five fields, never more often than every 15 minutes, read in the vault's Work hours time zone (a `timeZone` argument is ignored)"),
    enabled: z.boolean().default(true).describe("A schedule's switch (off: only schedule_tick creates its task)"),
    flowId: z.string().trim().min(1).nullable().default(null).describe("A task now only: the flow started for it next (flow_run with its id); the task goes to that flow's first agent and waits, blocked, until the flow starts"),
  }),
  async run(context, input) {
    const description = taskDescription(input);

    if (!description.ok) {
      return description;
    }

    if (input.cron !== null && input.runConfig !== null) {
      return { ok: false, error: "A run config belongs to a task created now; a schedule's tasks take none yet." } as const;
    }

    if (input.cron !== null && input.pcCheckout !== null) {
      return { ok: false, error: "A PC checkout belongs to a task created now; a schedule's tasks name none." } as const;
    }

    if (input.cron !== null && input.priority !== null) {
      return { ok: false, error: "A priority belongs to a task created now; a schedule's tasks take none yet." } as const;
    }

    const problem = modelProblem(input);

    if (problem !== null) {
      return { ok: false, error: problem } as const;
    }

    const described = { ...input, description: description.value };

    return input.cron === null ? createTask(context, described) : createSchedule(context, described, input.cron);
  },
};

// The description the task is saved with: the demonstration input block of a demonstration, the test-suite block of a test.
function taskDescription(input: CreateTaskInput): Outcome<string> {
  const demonstration = demonstrationTaskDescription(input.type, input.description, input.demonstration);

  return demonstration.ok ? testSuiteTaskDescription(input.type, demonstration.value, input.testSuite) : demonstration;
}

function modelProblem(input: CreateTaskInput): string | null {
  if (input.model === null) {
    return input.effort === null ? null : "An effort belongs to a model: set model with it.";
  }

  return input.cron === null ? unlistedModelProblem(input.model) : "A model belongs to a task created now; a schedule's tasks use their agent's.";
}

async function createTask(context: ActionContext, input: CreateTaskInput) {
  const created = await context.powerloom.createTask({ vault: input.vault, type: input.type, title: input.title, description: input.description, pbi: input.pbi, repos: input.repos, runConfig: input.runConfig, model: input.model, effort: input.effort, pcCheckout: input.pcCheckout, flowId: input.flowId, priority: input.priority }, context.actor);

  return mapOutcome(created, (task): CreatedTaskOrSchedule => ({ taskId: task.id, pbiId: task.pbiId, scheduleId: null, message: `${task.id} created; an agent taking ${input.type} tasks picks it up.` }));
}

async function createSchedule(context: ActionContext, input: CreateTaskInput, cron: string) {
  const saved = await context.powerloom.saveSchedule({ id: null, name: input.title, vault: input.vault, cron, enabled: input.enabled, taskType: input.type, description: input.description, pbi: input.pbi, repos: input.repos });

  return mapOutcome(saved, (schedule): CreatedTaskOrSchedule => ({ taskId: null, pbiId: null, scheduleId: schedule.id, message: `Schedule ${schedule.id} "${schedule.name}" saved (${schedule.cron}${schedule.enabled ? "" : ", off"}).` }));
}
