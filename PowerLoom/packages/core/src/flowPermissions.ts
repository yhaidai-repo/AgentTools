import type { FlowAgentNode, FlowDefinition, FlowEdge } from "./models/FlowDefinition";
import { flowKindOf } from "./models/FlowKind";
import type { FlowPermission } from "./models/FlowPermission";

// The permissions of an orchestrated flow (PowerLoom Flow, coordinator stage 3b), mirrored by the backend's FlowGraph.PermissionsFrom.
// Its one entry node (the Coordinator) may call every node connected to it, directly or through worker edges (user decision 2026-11-30):
// the edges of a worker give the order the work is meant to go in, never a limit, and a node no edge path from the entry reaches never
// runs. Only the entry holds the permissions: a worker's own edges are its hand-offs (handOffsOf), which wait for the Coordinator's
// yes instead of starting the next node. Each edge is a permission of its own, even next to an edge to the same worker. An edge says only
// whom may be called: the Coordinator chooses a live session or a task per call, and no count caps the calls (user decision 2026-11-29;
// the run limits and budgets do). In an Ask flow a person approves each worker (flowApprovalOf).

/** The permissions of the node `fromNodeId`: for the entry of an orchestrated flow one per edge on a path from it, nearest first (each leaving a node the entry reaches); no other node and no other kind has any. */
export function permissionsOf(definition: FlowDefinition, fromNodeId: string): FlowPermission[] {
  const entry = entryNodeOf(definition);

  if (entry === null || entry.id !== fromNodeId) {
    return [];
  }

  return reachedEdgesOf(definition, entry).flatMap((edge) => permissionOf(definition, edge));
}

/** What a worker's task of an orchestrated flow may hand on: one permission per edge out of it that the entry reaches. Nothing for the entry, and nothing in any other kind. */
export function handOffsOf(definition: FlowDefinition, workerNodeId: string): FlowPermission[] {
  const entry = entryNodeOf(definition);

  if (entry === null || entry.id === workerNodeId) {
    return [];
  }

  return permissionsOf(definition, entry.id).filter((permission) => permission.from === workerNodeId);
}

// The edges on a path from the entry, nearest first: the entry's own, then those of the nodes they lead to, and so on. An edge back into the
// entry is refused by a save; should a snapshot hold one, the entry still can't call itself.
function reachedEdgesOf(definition: FlowDefinition, entry: FlowAgentNode): FlowEdge[] {
  const reached = new Set([entry.id]);
  const pending = [entry.id];
  const edges: FlowEdge[] = [];

  while (pending.length > 0) {
    const leaving = edgesLeaving(definition, pending.shift() as string, entry.id);
    const fresh = [...new Set(leaving.map((edge) => edge.to))].filter((id) => !reached.has(id));

    edges.push(...leaving);
    fresh.forEach((id) => reached.add(id));
    pending.push(...fresh);
  }

  return edges;
}

function edgesLeaving(definition: FlowDefinition, nodeId: string, entryId: string): FlowEdge[] {
  const known = new Set(definition.nodes.map((node) => node.id));

  return definition.edges.filter((edge) => edge.from === nodeId && edge.to !== entryId && edge.to !== nodeId && known.has(edge.to));
}

/**
 * The node an orchestrated flow starts with, whose edges, and those of the nodes they reach, are its permissions: its one marked entry. Null for any other kind, and when
 * none or several are marked: a save refuses those (entryProblems), and no other node takes the entry's place.
 */
export function entryNodeOf(definition: FlowDefinition): FlowAgentNode | null {
  if (flowKindOf(definition) !== "orchestrated") {
    return null;
  }

  const entries = definition.nodes.filter((node) => node.entry === true);

  return entries.length === 1 ? entries[0] : null;
}

/**
 * A node of an orchestrated flow other than its entry: an agent the entry may call, never a step the execution waits for (the backend's
 * FlowGraph.IsWorker). False in any other kind, and without exactly one entry.
 */
export function isWorkerNode(definition: FlowDefinition, nodeId: string): boolean {
  const entry = entryNodeOf(definition);

  return entry !== null && entry.id !== nodeId;
}

/** The ids of the flow's worker nodes (isWorkerNode); none for a fixed flow. */
export function workerNodeIdsOf(definition: FlowDefinition): string[] {
  return definition.nodes.map((node) => node.id).filter((id) => isWorkerNode(definition, id));
}

function permissionOf(definition: FlowDefinition, edge: FlowEdge): FlowPermission[] {
  const node = definition.nodes.find((candidate) => candidate.id === edge.to);

  if (node === undefined) {
    return [];
  }

  return [{ edgeId: edge.id, from: edge.from, node }];
}
