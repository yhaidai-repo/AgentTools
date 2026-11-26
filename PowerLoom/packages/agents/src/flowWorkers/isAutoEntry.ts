import { entryNodeOf, flowApprovalOf } from "@powerloom/core";
import { nodeKeyOf } from "../taskCreation/flowCalls";
import type { OrchestratedCaller } from "./models/OrchestratedCaller";

/** Whether the run's task is the entry of an Auto orchestrated flow, by its execution's stored definition: the flow's own mode decides
 *  (user decision 2026-11-26), and the entry's task carries the entry node's key (a task that only inherited the node doesn't). Its run is
 *  the Coordinator that resolves what waits in the execution; PowerLoom decides the same way (CoordinatorScope) and refuses any other. */
export function isAutoEntry({ definition, markers, key }: OrchestratedCaller): boolean {
  const entry = definition === null ? null : entryNodeOf(definition);

  return definition !== null && entry !== null && flowApprovalOf(definition) === "auto" && key === nodeKeyOf(markers.flowExecutionId, entry.id);
}
