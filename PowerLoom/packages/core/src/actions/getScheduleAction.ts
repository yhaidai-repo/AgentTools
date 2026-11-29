import { z } from "zod";
import type { Action } from "../models/Action";
import type { TaskSchedule } from "../models/TaskSchedule";
import { readTaskSchedule } from "../taskSchedules";
import { vaultInput } from "./inputs";

const input = z.object({
  id: z.number().int().positive().describe("The schedule's id, as schedule_list gives it"),
  vault: vaultInput,
});

type GetScheduleInput = z.infer<typeof input>;

export const getScheduleAction: Action<GetScheduleInput, TaskSchedule> = {
  name: "schedule.get",
  effect: "read",
  description: "Read one scheduled task by its id: name, agent, cron and the time zone it is read in (timeZone null: UTC, a schedule from before zones), the task params each tick creates, enabled, and the last tick's time and result.",
  input,
  async run(context, input) {
    const schedule = await readTaskSchedule(context.db, input.id);

    if (!schedule) {
      return { ok: false, error: `Schedule ${input.id} isn't in PowerLoom.` };
    }

    if (schedule.vault !== input.vault) {
      return { ok: false, error: `Schedule ${input.id} isn't in vault ${input.vault}: it belongs to ${schedule.vault}.` };
    }

    return { ok: true, value: schedule };
  },
};
