import { z } from "zod";
import type { Action } from "../models/Action";
import type { SavedSchedule } from "../models/SavedSchedule";
import { demonstrationTaskDescription, type DemonstrationInput } from "../demonstrations/taskInput";
import type { Outcome } from "../models/Outcome";
import type { TestSuiteInput } from "../models/TestSuiteInput";
import { testSuiteTaskDescription } from "../testSuite/taskInput";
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
  pbi: string | null;
  repos: string[];
  demonstration: DemonstrationInput | null;
  testSuite: TestSuiteInput | null;
}

// The schedule page's Save: a schedule by task type. An existing schedule keeps its vault.
export const saveScheduleAction: Action<SaveScheduleInput, SavedSchedule> = {
  name: "schedule.save",
  description: "Create or change a schedule by task type: on its cron (read in the vault's Work hours time zone, which a schedule cannot change; a `timeZone` argument is ignored) it creates the described task for any agent taking the type, none while the last one still waits. Read it first with schedule_get when changing one. Ask the user for whatever they didn't say (name, cron, type, what to do, the PBI where the type needs one, a demonstration's inputs) and show them the schedule before saving.",
  input: z.object({
    id: z.number().int().positive().nullable().default(null).describe("The schedule to change (schedule_list); null for a new one"),
    vault: vaultInput.nullable().default(null).describe("A new schedule's vault; a changed one keeps its own"),
    name: z.string().trim().min(1).max(120).describe("The schedule's name, also its tasks' title"),
    cron: z.string().trim().min(1).describe("When it ticks, e.g. 0 7 * * 1; five fields, never more often than every 15 minutes (every run is a paid one). Read in the vault's Work hours time zone (this PC's zone while the vault chose none)"),
    enabled: z.boolean().default(true).describe("Whether it ticks (default on)"),
    type: taskFields.type,
    description: taskFields.description,
    pbi: taskFields.pbi,
    repos: taskFields.repos,
    demonstration: taskFields.demonstration,
    testSuite: taskFields.testSuite,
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

    const description = taskDescription(input);

    if (!description.ok) {
      return description;
    }

    const saved = await context.powerloom.saveSchedule({ id: input.id, name: input.name, vault, cron: input.cron, enabled: input.enabled, taskType: input.type, description: description.value, pbi: input.pbi, repos: input.repos });

    return mapOutcome(saved, (schedule) => schedule);
  },
};

// The description the schedule's tasks are saved with: the demonstration input block of a demonstration, the test-suite block of a test.
function taskDescription(input: SaveScheduleInput): Outcome<string> {
  const demonstration = demonstrationTaskDescription(input.type, input.description, input.demonstration);

  return demonstration.ok ? testSuiteTaskDescription(input.type, demonstration.value, input.testSuite) : demonstration;
}
