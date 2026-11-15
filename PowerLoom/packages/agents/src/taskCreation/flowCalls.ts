import { approvalOf, assigneeOfAgent, callNodeFor, callRound, flowRunConfigOf, flowTaskKey, loopCallOf, loopOfNode, readExecutionSnapshot, type ExecutionSnapshot, type FlowAgentNode, type FlowDefinition, type FlowMarkers } from "@powerloom/core";
import { handoff, localItem, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { TaskCommitContext } from "./models/TaskCommitContext";
import type { CreatedTask } from "./models/CreatedTask";

const IMPLEMENT_KIND = "implement";
const OPEN_STATUSES = ["open", "in-progress", "blocked"];

type DependsOnData = { dependsOn?: unknown } | null;

/** The node's task an agent's hand-off or create_task reaches inside an execution. */
export type FlowPlacement =
  /** The node already has a task that is still open: the hand-off joins it (a hand-off row and a dependency). `review` is the approval the sender's run asked for, if the node's task must wait for it. */
  | { kind: "attach"; taskId: string; data: object; review: string | null }
  /** The node has no task yet: the hand-off creates it, keyed and marked as the node's own, waiting for the node's other required predecessors and for the sender's approval review. `round` is the round of the node's loop the task belongs to (null for a node outside any loop). */
  | { kind: "node"; node: FlowAgentNode; snapshot: ExecutionSnapshot; waitsFor: string[]; review: string | null; round: number | null }
  /** The node's task is closed already (a hand-back loop) or the kind is a docs one: a plain task for the node's agent. */
  | { kind: "pinned"; agent: string }
  /** Outside an execution, or to a kind the creating node doesn't call: today's plain task, for any agent of the kind. */
  | { kind: "free" };

export const FREE: FlowPlacement = { kind: "free" };

/**
 * A cancelled execution (a person's cancel, or a start over that ended it) places nothing: a run still finishing in it creates
 * no hand-off and no task, so the execution does no more paid work. The status is read with a shared row lock, held to the end
 * of the caller's transaction: a cancel (an update of the row) waits for a commit in progress, and a commit that starts after
 * the cancel sees it, so no task slips into an execution that is being cancelled.
 */
export async function executionIsCancelled(db: PowerLoomDb, flow: FlowMarkers | null | undefined): Promise<boolean> {
  if (!flow) {
    return false;
  }

  const result = await db.execute(sql`select status from flow_execution where id = ${flow.flowExecutionId} for share`);

  return (result.rows as { status?: string }[])[0]?.status === "cancelled";
}

/**
 * Why a hand-off (or create_task) of `kind` from the creating task must not be made, for the tool to say so while the agent can
 * still change its mind (the commit refuses the same hand-back as a backstop): the call that goes another round past the loop's
 * maximum, and a hand-back and a hand-on out of the loop in the same run (`earlierKinds`: what the run noted before). Null when it may be made.
 */
export async function loopRefusalOf(db: PowerLoomDb, flow: FlowMarkers | null | undefined, kind: string, earlierKinds: readonly string[], isHandOff = false): Promise<string | null> {
  const snapshot = flow ? await readExecutionSnapshot(db, flow.flowExecutionId) : null;

  if (isHandOff && flow && snapshot && isHandOffToOwnStep(snapshot.definition, flow, kind)) {
    return SELF_HANDOFF_REFUSAL;
  }

  const node = flow && snapshot ? callNodeFor(snapshot.definition, flow.flowNodeId, kind) : null;

  if (!flow || !snapshot || !node) {
    return null;
  }

  const { refusal } = callRound(snapshot.definition, flow.flowNodeId, node.id, flow.flowRound ?? 1);

  return refusal ?? loopConflictOf(snapshot.definition, flow, node.id, earlierKinds);
}

// Handing back (another round) and handing on out of the loop (it ends) are two answers to the same question: the second one is refused.
function loopConflictOf(definition: FlowDefinition, flow: FlowMarkers, nodeId: string, earlierKinds: readonly string[]): string | null {
  const call = loopCallOf(definition, flow.flowNodeId, nodeId);
  const earlier = earlierKinds.map((kind) => callNodeFor(definition, flow.flowNodeId, kind)).map((node) => (node ? loopCallOf(definition, flow.flowNodeId, node.id) : null));

  if (call === "back" && earlier.includes("on")) {
    return `You already handed on out of the loop in this run, which ends it: you can't hand back to "${nodeId}" as well.`;
  }

  return call === "on" && earlier.includes("back") ? `You already handed back to the loop's first step in this run: you can't hand on to "${nodeId}" as well. Choose one.` : null;
}

export function nodeKeyOf(executionId: string, nodeId: string, round: number | null = null): string {
  return flowTaskKey(executionId, nodeId, round);
}

// The calls of the creating node (its edges out, required and optional) say which node a task of `kind` is for. The node's
// own task is found by its key under an advisory lock, so two predecessors handing off at once meet one task, not two.
// The node's task waits for the review the sender's task handed to a person with gate approve when the sender's approval
// is `ask` (user decision 2026-11-07), whatever depends_on the agent set: approval is enforced here, not asked of the agent.
// A node in a loop has a task per round (callRound): the call that closes the loop makes the next round's task, and past the loop's
// maximum it is refused with an error that says so, whatever the sender's run config allowed.
export async function placementOf(db: PowerLoomDb, flow: FlowMarkers | null | undefined, kind: string, joinsNodeTask: boolean, senderTaskId: string): Promise<FlowPlacement> {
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

  const { round, refusal } = callRound(snapshot.definition, flow.flowNodeId, node.id, flow.flowRound ?? 1);

  if (refusal) {
    throw new Error(refusal);
  }

  const key = nodeKeyOf(flow.flowExecutionId, node.id, round);

  await db.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`);

  const [existing] = await db.select({ id: localItem.id, status: localItem.status, data: localItem.data }).from(localItem).where(sql`${localItem.data}->>'key' = ${key}`);

  if (existing && !OPEN_STATUSES.includes(existing.status)) {
    return { kind: "pinned", agent: node.agent };
  }

  const review = await approvalReviewOf(db, snapshot.definition, flow, senderTaskId);

  return existing
    ? { kind: "attach", taskId: existing.id, data: existing.data ?? {}, review }
    : { kind: "node", node, snapshot, waitsFor: await predecessorTasks(db, snapshot.definition, flow, node.id, round), review, round };
}

// A hand-off to the kind of the step it is made from, with no call edge to that kind: it would make a second task for the same
// agent next to the step, which the dispatcher could start at once.
function isHandOffToOwnStep(definition: FlowDefinition, flow: FlowMarkers, kind: string): boolean {
  const ownNode = definition.nodes.find((node) => node.id === flow.flowNodeId);

  return ownNode?.type === "agent" && ownNode.kind === kind && callNodeFor(definition, flow.flowNodeId, kind) === null;
}

const SELF_HANDOFF_REFUSAL = "To run this step again after answers, ask the question (it waits and re-runs) or use waiting_for; a hand-off to yourself is not allowed.";

// The latest review the sender's task handed to a person with gate approve, when the sender's approval is ask: what must be
// approved before what follows starts (HandoffGates then lets it through only as the gate allows). None under auto.
async function approvalReviewOf(db: PowerLoomDb, definition: FlowDefinition, flow: FlowMarkers, senderTaskId: string): Promise<string | null> {
  const sender = definition.nodes.find((node) => node.id === flow.flowNodeId);

  if (!sender || approvalOf(definition, sender) !== "ask") {
    return null;
  }

  const [review] = await db
    .select({ id: handoff.toItemId })
    .from(handoff)
    .where(and(eq(handoff.fromTaskId, senderTaskId), eq(handoff.intent, "review"), eq(handoff.gate, "approve")))
    .orderBy(desc(handoff.id))
    .limit(1);

  return review?.id ?? null;
}

// The tasks of the node's other required predecessors that exist already: the node waits for all of them (fan-in). A predecessor
// in the node's own loop is the one of the node's round.
async function predecessorTasks(db: PowerLoomDb, definition: FlowDefinition, flow: FlowMarkers, nodeId: string, round: number | null): Promise<string[]> {
  const loop = loopOfNode(definition, nodeId);
  const keys = definition.edges
    .filter((edge) => edge.kind === "required" && edge.to === nodeId && edge.from !== flow.flowNodeId)
    .map((edge) => nodeKeyOf(flow.flowExecutionId, edge.from, loop?.nodes.includes(edge.from) ? round : null));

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
  const { node, snapshot, round } = placement;
  const markers = {
    flowExecutionId: flow.flowExecutionId,
    flowNodeId: node.id,
    flowId: snapshot.flowId,
    flowVersion: snapshot.flowVersion,
    key: nodeKeyOf(flow.flowExecutionId, node.id, round),
    runConfig: flowRunConfigOf(snapshot.definition, node, round ?? 1),
    ...(round === null ? {} : { flowRound: round }),
  };

  return node.kind === IMPLEMENT_KIND ? { ...markers, readsReview: true } : markers;
}

/**
 * What the created task waits for: its own dependencies, the senders it joins (a sender that only asks is waiting for the
 * task itself), the sender's approval review and, for the node's own task, the node's other required predecessors.
 */
export function waitsOf(task: CreatedTask, context: TaskCommitContext, placement: FlowPlacement): string[] {
  const sender = task.handoff && task.handoff.intent !== "ask" && placement.kind !== "free" ? [context.parentTaskId] : [];
  const predecessors = placement.kind === "node" ? placement.waitsFor : [];
  const review = placement.kind === "node" || placement.kind === "attach" ? placement.review ? [placement.review] : [] : [];

  return [...new Set([...task.dependsOn, ...sender, ...predecessors, ...review])];
}

export function dependenciesOfData(data: object): string[] {
  const dependsOn = (data as DependsOnData)?.dependsOn;

  return Array.isArray(dependsOn) ? dependsOn.filter((id): id is string => typeof id === "string") : [];
}
