import type { ActionContext } from "../models/ActionContext";
import type { WorkScheduleAnswer } from "../models/WorkScheduleAnswer";
import type { WorkScheduleForecast } from "../models/WorkScheduleForecast";
import { runConfigOf } from "../runConfig";

export function workScheduleAnswerOf(context: ActionContext, forecast: WorkScheduleForecast): WorkScheduleAnswer {
  const { saved, items, diff, lanes, capacitySource, google } = forecast;
  const approval = context.callingRun ? { approval: runConfigOf(context.callingRun.task.data).approval } : {};

  return { saved, slotsAdded: diff.addedSlots.length, slotsRemoved: diff.removedSlots.length, changedItems: diff.changedItems, items, lanes, capacitySource, google, ...approval };
}
