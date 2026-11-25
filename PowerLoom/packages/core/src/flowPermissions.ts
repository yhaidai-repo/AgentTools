import type { FlowDefinition } from "./models/FlowDefinition";
import type { FlowPermission } from "./models/FlowPermission";

/** The permissions the node `fromNodeId` has: one per edge out of the entry of an orchestrated flow. */
export function permissionsOf(_definition: FlowDefinition, _fromNodeId: string): FlowPermission[] {
  return [];
}
