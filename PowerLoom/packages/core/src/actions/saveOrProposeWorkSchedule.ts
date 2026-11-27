import type { ActionContext } from "../models/ActionContext";
import type { Outcome } from "../models/Outcome";
import type { WorkScheduleAnswer } from "../models/WorkScheduleAnswer";
import type { WorkScheduleSaveRequest } from "../models/WorkScheduleSaveRequest";
import { runConfigOf } from "../runConfig";
import { mapOutcome } from "./mapOutcome";
import { workScheduleAnswerOf } from "./workScheduleAnswerOf";

// A run whose approval is ask never saves: it proposes, and PowerLoom saves once the user applies the proposal. This holds
// for every call in such a run, one a user action's script makes too.
export async function saveOrProposeWorkSchedule(context: ActionContext, vault: string, request: WorkScheduleSaveRequest): Promise<Outcome<WorkScheduleAnswer>> {
  const asks = context.run !== undefined && runConfigOf(context.run.task.data).approval === "ask";

  return asks ? propose(context, vault, request) : save(context, vault, request);
}

async function save(context: ActionContext, vault: string, request: WorkScheduleSaveRequest): Promise<Outcome<WorkScheduleAnswer>> {
  return mapOutcome(await context.powerloom.saveWorkSchedule(vault, request), (forecast) => workScheduleAnswerOf(context, forecast));
}

async function propose(context: ActionContext, vault: string, request: WorkScheduleSaveRequest): Promise<Outcome<WorkScheduleAnswer>> {
  return mapOutcome(await context.powerloom.proposeWorkSchedule(vault, request), ({ forecast, itemId }) => ({ ...workScheduleAnswerOf(context, forecast), ...(itemId ? { proposal: itemId } : {}) }));
}
