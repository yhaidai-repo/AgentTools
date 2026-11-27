import { z } from "zod";
import type { Action } from "../models/Action";
import { mapOutcome } from "./mapOutcome";

export const deleteScheduleAction: Action<{ id: number }, { id: number }> = {
  name: "schedule.delete",
  effect: "destructive",
  description: "Delete a schedule: it creates no more tasks; the tasks it already made stay. Confirm with the user first, naming the schedule.",
  input: z.object({ id: z.number().int().positive().describe("The schedule (schedule_list)") }),
  async run(context, input) {
    return mapOutcome(await context.powerloom.deleteSchedule(input.id), () => ({ id: input.id }));
  },
};
