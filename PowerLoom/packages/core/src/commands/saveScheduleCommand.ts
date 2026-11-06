import { z } from "zod";
import type { Command } from "../models/Command";
import type { SavedSchedule } from "../models/SavedSchedule";
import { demonstrationTaskDescription, type DemonstrationInput } from "../demonstrations/taskInput";
import { readTaskSchedule } from "../taskSchedules";
import { vaultInput } from "./inputs";
import { mapOutcome } from "./mapOutcome";
import { taskFields } from "./taskFields";

interface SaveScheduleInput {
  id: number | null;
  vault: string | null;
  name: string;
  cron: string;
  enabled: boolean;
  type: string;
  description: string;
  acceptanceCriteria: string;
  pbi: string | null;
  repos: string[];
  demonstration: DemonstrationInput | null;
  flowId: string | null;
}

// The schedule page's Save: a schedule by task type, or of a flow. An existing schedule keeps its vault and its flow.
export const saveScheduleCommand: Command<SaveScheduleInput, SavedSchedule> = {
  name: "schedule.save",
  description: "Create or change a schedule by task type: on its cron it creates the described task for any agent taking the type, none while the last one still waits. Read it first with schedule_get when changing one. With flowId, each tick runs that flow (flow_list) for a new task made from the name, description and acceptance criteria instead (the type is the flow's first agent's, so leave it out), none while the schedule's last execution still runs. Ask the user for whatever they didn't say (name, cron, type, what to do, when it is done, the PBI where the type needs one, a demonstration's inputs) and show them the schedule before saving.",
  input: z.object({
    id: z.number().int().positive().nullable().default(null).describe("The schedule to change (schedule_list); null for a new one"),
    vault: vaultInput.nullable().default(null).describe("A new schedule's vault; a changed one keeps its own"),
    name: z.string().trim().min(1).max(120).describe("The schedule's name, also its tasks' title"),
    cron: z.string().trim().min(1).describe("When it ticks, e.g. 0 7 * * 1"),
    enabled: z.boolean().default(true),
    type: z.string().trim().default("").describe(`${taskFields.type.description}. Leave it out with flowId`),
    description: taskFields.description,
    acceptanceCriteria: taskFields.acceptanceCriteria,
    pbi: taskFields.pbi,
    repos: taskFields.repos,
    demonstration: taskFields.demonstration,
    flowId: z.string().trim().min(1).nullable().default(null).describe("The flow each tick runs for a new task (flow_list); null for a schedule that creates tasks, and a changed schedule keeps its flow"),
  }),
  async run(context, input) {
    const previous = input.id === null ? null : await readTaskSchedule(context.db, input.id);
    const vault = previous?.vault ?? input.vault;

    if (input.id !== null && !previous) {
      return { ok: false, error: `No schedule ${input.id} (schedule.list names them).` };
    }

    if (!vault) {
      return { ok: false, error: "A new schedule needs its vault." };
    }

    if (!input.type && !input.flowId && !previous?.flowId) {
      return { ok: false, error: "A schedule needs a task type or a flow." };
    }

    const description = demonstrationTaskDescription(input.type, input.description, input.demonstration);

    if (!description.ok) {
      return description;
    }

    const saved = await context.powerloom.saveSchedule({ id: input.id, name: input.name, vault, cron: input.cron, enabled: input.enabled, taskType: input.type, description: description.value, acceptanceCriteria: input.acceptanceCriteria, pbi: input.pbi, repos: input.repos, flowId: input.flowId });

    return mapOutcome(saved, (schedule) => schedule);
  },
};
