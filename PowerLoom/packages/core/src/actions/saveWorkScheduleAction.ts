import type { Action } from "../models/Action";
import type { WorkScheduleAnswer } from "../models/WorkScheduleAnswer";
import type { WorkScheduleLock } from "../models/WorkScheduleLock";
import { saveOrProposeWorkSchedule } from "./saveOrProposeWorkSchedule";
import { scheduleVaultOf, workScheduleInput, workScheduleRunInput } from "./workScheduleInputs";
import { workScheduleRequestOf } from "./workScheduleRequestOf";

type SaveWorkScheduleInput = { vault?: string; locks: WorkScheduleLock[] | null };

export const saveWorkScheduleAction: Action<SaveWorkScheduleInput, WorkScheduleAnswer> = {
  name: "workSchedule.save",
  description: "Save a vault's work schedule: PowerLoom forecasts it again, starting now, and replaces the saved slots, unless nothing differs; with Google Calendar on, the saved schedule is then shown in the user's PowerLoom calendar. Forecast first (workSchedule_forecast), show the user the items that move or turn late, and save after their yes.",
  input: workScheduleInput,
  inRun: {
    description: "Save the work schedule of your task's vault: PowerLoom forecasts it again, starting now, and replaces the saved slots, unless nothing differs; with Google Calendar on, the saved schedule is then shown in the user's PowerLoom calendar. Forecast first. When the forecast's approval is ask, nothing is saved: the user gets one task to apply or reject the new schedule (answered as proposal), in place of an earlier one still open, and you carry on without waiting for it. Calling it saves the estimate you recorded with record_estimate first.",
    input: workScheduleRunInput,
  },
  async run(context, input) {
    const vault = scheduleVaultOf(context, input);
    const request = await workScheduleRequestOf(context, vault, input.locks);
    return saveOrProposeWorkSchedule(context, vault, { ...request, actor: context.actor, runId: context.run?.runId ?? null });
  },
};
