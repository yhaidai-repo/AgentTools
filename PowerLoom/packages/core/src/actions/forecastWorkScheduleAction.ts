import type { Action } from "../models/Action";
import type { WorkScheduleAnswer } from "../models/WorkScheduleAnswer";
import type { WorkScheduleLock } from "../models/WorkScheduleLock";
import { mapOutcome } from "./mapOutcome";
import { workScheduleAnswerOf } from "./workScheduleAnswerOf";
import { scheduleVaultOf, workScheduleInput, workScheduleRunInput } from "./workScheduleInputs";
import { workScheduleRequestOf } from "./workScheduleRequestOf";

type ForecastWorkScheduleInput = { vault?: string; locks: WorkScheduleLock[] | null };

export const forecastWorkScheduleAction: Action<ForecastWorkScheduleInput, WorkScheduleAnswer> = {
  name: "workSchedule.forecast",
  effect: "read",
  description: "Forecast when each open PBI and task of a vault with an estimate gets done, starting now, from the latest estimates, the vault's estimate accuracy, the parallel agent runs, the user's work hours and, with Google Calendar on, the user's busy times and the events they moved there. Answers each item's dates (UTC; late: after the current sprint's finish), what differs from the saved work schedule and google (used, off, or failed: planned without Google, say so). Writes nothing; workSchedule_save saves it.",
  input: workScheduleInput,
  inRun: {
    description: "Forecast the work schedule of your task's vault, starting now: each item's implementation start and result date (UTC; late: after the current sprint's finish), what differs from the saved schedule, google (whether the user's Google Calendar counted: used, off or failed), and approval, which says how this run may save it. Calling it saves the estimate you recorded with record_estimate first, so the forecast uses it; the schedule itself is not written.",
    input: workScheduleRunInput,
  },
  async run(context, input) {
    const vault = scheduleVaultOf(context, input);
    const request = await workScheduleRequestOf(context, vault, input.locks);

    return mapOutcome(await context.powerloom.forecastWorkSchedule(vault, request), (forecast) => workScheduleAnswerOf(context, forecast));
  },
};
