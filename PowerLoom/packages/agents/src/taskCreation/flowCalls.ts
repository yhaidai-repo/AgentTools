import { assigneeOfAgent, callNodeFor, flowRunConfigOf, readExecutionSnapshot, type ExecutionSnapshot, type FlowAgentNode, type FlowDefinition, type FlowMarkers } from "@powerloom/core";
import { localItem, type PowerLoomDb } from "@powerloom/db";
import { inArray, sql } from "drizzle-orm";
import type { TaskCommitContext } from "./models/TaskCommitContext";
import type { CreatedTask } from "./models/CreatedTask";

const IMPLEMENT_KIND = "implement";
const OPEN_STATUSES = ["open", "in-progress", "blocked"];

type DependsOnData = { dependsOn?: unknown } | null;

/** The node's task an agent's hand-off or create_task reaches inside an execution. */
export type FlowPlacement =
  /** The node already has a task that is still open: the hand-off joins it (a hand-off row and a dependency). */
  | { kind: "attach"; taskId: string; data: object }
  /** The node has no task yet: the hand-off creates it, keyed and marked as the node's own, waiting for the node's other required predecessors. */
  | { kind: "node"; node: FlowAgentNode; snapshot: ExecutionSnapshot; waitsFor: string[] }
  /** The node's task is closed already (a hand-back loop) or the kind is a docs one: a plain task for the node's agent. */
  | { kind: "pinned"; agent: string }
  /** Outside an execution, or to a kind the creating node doesn't call: today's plain task, for any agent of the kind. */
  | { kind: "free" };

export const FREE: FlowPlacement = { kind: "free" };

export function nodeKeyOf(executionId: string, nodeId: string): string {
  return `${executionId}:${nodeId}`;
}

// The calls of the creating node (its edges out, required and optional) say which node a task of `kind` is for. The node's
// own task is found by its key under an advisory lock, so two predecessors handing off at once meet one task, not two.
export async function placementOf(db: PowerLoomDb, flow: FlowMarkers | null | undefined, kind: string, joinsNodeTask: boolean): Promise<FlowPlacement> {
  if (!flow) {
    return FREE;
  }

  const snapshot = await readExecutionSnapshot(db, flow.flowExecutionId);
  const node = snapshot ? callNodeFor(snapshot.definition, flow.flowNodeId, kind) : null;

  if (!snapshot || !node) {
    return FREE;
  }

  if (!joinsNodeTask) {
    return { kind: "pinned", agent: node.agent };
  }

  const key = nodeKeyOf(flow.flowExecutionId, node.id);

  await db.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`);

  const [existing] = await db.select({ id: localItem.id, status: localItem.status, data: localItem.data }).from(localItem).where(sql`${localItem.data}->>'key' = ${key}`);

  if (!existing) {
    return { kind: "node", node, snapshot, waitsFor: await predecessorTasks(db, snapshot.definition, flow, node.id) };
  }

  return OPEN_STATUSES.includes(existing.status) ? { kind: "attach", taskId: existing.id, data: existing.data ?? {} } : { kind: "pinned", agent: node.agent };
}

// The tasks of the node's other required predecessors that exist already: the node waits for all of them (fan-in).
async function predecessorTasks(db: PowerLoomDb, definition: FlowDefinition, flow: FlowMarkers, nodeId: string): Promise<string[]> {
  const keys = definition.edges
    .filter((edge) => edge.kind === "required" && edge.to === nodeId && edge.from !== flow.flowNodeId)
    .map((edge) => nodeKeyOf(flow.flowExecutionId, edge.from));

  if (keys.length === 0) {
    return [];
  }

  const rows = await db.select({ id: localItem.id }).from(localItem).where(inArray(sql<string>`${localItem.data}->>'key'`, keys));

  return rows.map((row) => row.id);
}

/** The assignee a placement gives an agent task: the node's agent, else any agent of the kind. */
export function pinnedAgentOf(placement: FlowPlacement): string | null {
  if (placement.kind === "node") {
    return assigneeOfAgent(placement.node.agent);
  }

  return placement.kind === "pinned" ? assigneeOfAgent(placement.agent) : null;
}

/** What makes the created task the node's own (the backend's FlowTaskData.Markers): execution, node, flow, key and the node's run config. */
export function nodeMarkers(placement: Extract<FlowPlacement, { kind: "node" }>, flow: FlowMarkers): object {
  const { node, snapshot } = placement;
  const markers = {
    flowExecutionId: flow.flowExecutionId,
    flowNodeId: node.id,
    flowId: snapshot.flowId,
    flowVersion: snapshot.flowVersion,
    key: nodeKeyOf(flow.flowExecutionId, node.id),
    runConfig: flowRunConfigOf(snapshot.definition, node),
  };

  return node.kind === IMPLEMENT_KIND ? { ...markers, readsReview: true } : markers;
}

/**
 * What the created task waits for: its own dependencies, the senders it joins (a sender that only asks is waiting for the
 * task itself) and, for the node's own task, the node's other required predecessors.
 */
export function waitsOf(task: CreatedTask, context: TaskCommitContext, placement: FlowPlacement): string[] {
  const sender = task.handoff && task.handoff.intent !== "ask" && placement.kind !== "free" ? [context.parentTaskId] : [];
  const predecessors = placement.kind === "node" ? placement.waitsFor : [];

  return [...new Set([...task.dependsOn, ...sender, ...predecessors])];
}

export function dependenciesOfData(data: object): string[] {
  const dependsOn = (data as DependsOnData)?.dependsOn;

  return Array.isArray(dependsOn) ? dependsOn.filter((id): id is string => typeof id === "string") : [];
}
