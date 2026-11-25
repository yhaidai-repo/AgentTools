import type { ApprovalMode } from "./models/ApprovalMode";
import type { FlowAgentNode, FlowDefinition, FlowEdge } from "./models/FlowDefinition";
import { flowKindOf } from "./models/FlowKind";
import type { FlowPermission } from "./models/FlowPermission";
import type { FlowWorkerMode } from "./models/FlowWorkerMode";

// The permissions of an orchestrated flow (PowerLoom Flow, coordinator stage 3b), mirrored by the backend's FlowGraph.PermissionsFrom.
// Its edges are what its one entry node (the Coordinator) may call, never an order: only the entry's own edges grant anything, so a
// worker's edges and a node no edge reaches grant nothing and no worker calls another. Each edge is a permission of its own, even next
// to an edge with the same worker and settings, and what it leaves out takes the agreed defaults: 5 messages per Coordinator run, the
// start and follow-ups included (Q-9000016-002); a live session (Q-9000016-003); the flow's approval, ask on either the flow or the
// edge winning (Q-9000016-004). These are what the run time limits the Coordinator to (its workers and their limits), not its
// admission: the agent sessions count and gate the calls.
const DEFAULT_EDGE_CALLS = 5;
const DEFAULT_WORKER_MODE: FlowWorkerMode = "live";

/** The permissions of the node `fromNodeId`, one per edge out of it in edge order: the entry of an orchestrated flow has them, no other node and no other kind does. */
export function permissionsOf(definition: FlowDefinition, fromNodeId: string): FlowPermission[] {
  const entry = entryNodeOf(definition);

  if (entry === null || entry.id !== fromNodeId) {
    return [];
  }

  // An edge back into the entry is refused by a save; should a snapshot hold one, the entry still can't call itself.
  return definition.edges.filter((edge) => edge.from === entry.id && edge.to !== entry.id).flatMap((edge) => permissionOf(definition, edge));
}

/**
 * The node an orchestrated flow starts with, whose edges are its permissions: its one marked entry. Null for any other kind, and when
 * none or several are marked: a save refuses those (entryProblems), and no other node takes the entry's place.
 */
export function entryNodeOf(definition: FlowDefinition): FlowAgentNode | null {
  if (flowKindOf(definition) !== "orchestrated") {
    return null;
  }

  const entries = definition.nodes.filter((node) => node.entry === true);

  return entries.length === 1 ? entries[0] : null;
}

function permissionOf(definition: FlowDefinition, edge: FlowEdge): FlowPermission[] {
  const node = definition.nodes.find((candidate) => candidate.id === edge.to);

  if (node === undefined) {
    return [];
  }

  return [{ edgeId: edge.id, node, maxCalls: edge.maxCalls ?? DEFAULT_EDGE_CALLS, mode: edge.mode ?? DEFAULT_WORKER_MODE, approval: effectiveApprovalOf(definition, edge) }];
}

// Auto only when both the flow and the edge are auto: a flow without an approval asks, and an edge without one takes the flow's. A node's
// own approval (kept only for flows saved with it) plays no part, so it can't turn an ask into an auto.
function effectiveApprovalOf(definition: FlowDefinition, edge: FlowEdge): ApprovalMode {
  const flowApproval = definition.approval ?? "ask";
  const edgeApproval = edge.approval ?? flowApproval;

  return flowApproval === "auto" && edgeApproval === "auto" ? "auto" : "ask";
}
