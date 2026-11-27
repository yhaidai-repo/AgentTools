import type { Action } from "../models/Action";
import type { SavedWorkSchedule } from "../models/SavedWorkSchedule";
import { scheduleVaultOf, workScheduleReadInput } from "./workScheduleInputs";

export const readWorkScheduleAction: Action<{ vault?: string }, SavedWorkSchedule> = {
  name: "workSchedule.read",
  effect: "read",
  description: "A vault's saved work schedule: the planned time slots of the agents and of the user for its open PBIs and tasks with an estimate, and each item's implementation start and result date, typical and 80% bound (UTC). savedAt is null while nothing is saved. Not the task schedules that run on a cron (schedule_list).",
  input: workScheduleReadInput,
  inRun: {
    description: "The saved work schedule of your task's vault: the planned slots and each item's implementation start and result date, typical and 80% bound (UTC). savedAt is null while nothing is saved.",
    input: workScheduleReadInput.omit({ vault: true }),
  },
  async run(context, input) {
    return context.powerloom.readWorkSchedule(scheduleVaultOf(context, input));
  },
};
