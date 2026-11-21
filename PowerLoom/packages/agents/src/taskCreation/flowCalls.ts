import { callNodeFor, callRound, flowTaskKey, loopCallOf, readExecutionSnapshot, type FlowDefinition, type FlowMarkers } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import { sql } from "drizzle-orm";

/** Whether the flow execution was cancelled (a person's cancel, or a start over that ended it): a run still finishing in it owes and asks nothing. Read-only: PowerLoom's items step checks again under a row lock when it writes. */
export async function executionIsCancelled(db: PowerLoomDb, flow: FlowMarkers | null | undefined): Promise<boolean> {
  if (!flow) {
    return false;
  }

  const result = await db.execute(sql`select status from flow_execution where id = ${flow.flowExecutionId}`);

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

/**
 * The open task a call of `kind` from the creating task would join instead of creating one (a node's task that is still open, as
 * ItemPlacement decides it when the run commits), for the tool to say that the model it was given can't apply; null when the call
 * makes a new task, or the run isn't in a flow. Read-only: PowerLoom decides again under the node's lock.
 */
export async function joinedOpenTaskOf(db: PowerLoomDb, flow: FlowMarkers | null | undefined, kind: string): Promise<string | null> {
  const snapshot = flow ? await readExecutionSnapshot(db, flow.flowExecutionId) : null;
  const node = flow && snapshot ? callNodeFor(snapshot.definition, flow.flowNodeId, kind) : null;

  if (!flow || !snapshot || !node) {
    return null;
  }

  const { round } = callRound(snapshot.definition, flow.flowNodeId, node.id, flow.flowRound ?? 1);
  const result = await db.execute(sql`select id, status from local_item where data->>'key' = ${nodeKeyOf(flow.flowExecutionId, node.id, round)}`);
  const [existing] = result.rows as { id: string; status: string }[];

  return existing && OPEN_STATUSES.includes(existing.status) ? existing.id : null;
}

const OPEN_STATUSES = ["open", "in-progress", "blocked"];

export function nodeKeyOf(executionId: string, nodeId: string, round: number | null = null): string {
  return flowTaskKey(executionId, nodeId, round);
}

// A hand-off to the kind of the step it is made from, with no call edge to that kind: it would make a second task for the same
// agent next to the step, which the dispatcher could start at once.
function isHandOffToOwnStep(definition: FlowDefinition, flow: FlowMarkers, kind: string): boolean {
  const ownNode = definition.nodes.find((node) => node.id === flow.flowNodeId);

  return ownNode?.type === "agent" && ownNode.kind === kind && callNodeFor(definition, flow.flowNodeId, kind) === null;
}

const SELF_HANDOFF_REFUSAL = "To run this step again after answers, ask the question (it waits and re-runs) or use waiting_for; a hand-off to yourself is not allowed.";
