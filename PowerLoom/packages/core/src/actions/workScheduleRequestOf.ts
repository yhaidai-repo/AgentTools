import { estimateCalibration } from "../estimates/estimateCalibration";
import type { ActionContext } from "../models/ActionContext";
import type { WorkScheduleLock } from "../models/WorkScheduleLock";
import type { WorkScheduleRequest } from "../models/WorkScheduleRequest";

// The vault's estimate accuracy, measured now, with the locks asked for.
export async function workScheduleRequestOf(context: ActionContext, vault: string, locks: WorkScheduleLock[] | null): Promise<WorkScheduleRequest> {
  return { ...(await estimateCalibration(context.db, vault)), locks };
}
