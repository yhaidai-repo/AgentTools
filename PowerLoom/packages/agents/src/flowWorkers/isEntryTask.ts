import { entryNodeOf } from "@powerloom/core";
import { nodeKeyOf } from "../taskCreation/flowCalls";
import type { OrchestratedCaller } from "./models/OrchestratedCaller";

/** Whether the run's task is the entry of an orchestrated flow, by its execution's stored definition: the entry's task carries the entry node's
 *  key (a task that only inherited the node doesn't). Its run is the flow's Coordinator. */
export function isEntryTask({ definition, markers, key }: OrchestratedCaller): boolean {
  const entry = definition === null ? null : entryNodeOf(definition);

  return entry !== null && key === nodeKeyOf(markers.flowExecutionId, entry.id);
}
