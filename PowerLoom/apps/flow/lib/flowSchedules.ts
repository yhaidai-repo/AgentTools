import { listFlowTaskSchedules } from "@powerloom/core/src/taskSchedules";
import { getDb } from "./db";
import { flowScheduleViewOf, type FlowScheduleView } from "./flowScheduleView";
import { getFlow } from "./flows";

/** The schedules that run a flow of the vault, by name; none for a flow that isn't in the vault. */
export async function loadFlowSchedules(flowId: string, vault: string): Promise<FlowScheduleView[]> {
  if (!(await getFlow(flowId, vault))) return [];

  return (await listFlowTaskSchedules(getDb(), flowId)).map(flowScheduleViewOf);
}
