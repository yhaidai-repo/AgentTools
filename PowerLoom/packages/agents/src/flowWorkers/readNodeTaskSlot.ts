import { callNodeFor, callRound, flowTaskKey } from "@powerloom/core";
import { localItem, type PowerLoomDb } from "@powerloom/db";
import { sql } from "drizzle-orm";
import type { NodeTaskSlot } from "../taskCreation/models/NodeTaskSlot";
import { targetOf } from "../taskCreation/taskTargets";
import type { OrchestratedCaller } from "./models/OrchestratedCaller";

// The statuses of a node's task a further call joins (the backend's ItemPlacement); after a closed one a call makes its own task.
const JOINABLE_STATUSES: readonly string[] = ["open", "in-progress", "blocked"];

/** The node a task of the task type is placed on, as the run's commit will place it; null when the call makes a task of its own: no
 *  call leads to such a node, the type is kept off the flow's nodes (docs), or the node's task is closed. */
export async function readNodeTaskSlot(db: PowerLoomDb, caller: Pick<OrchestratedCaller, "definition" | "markers">, assignee: string): Promise<NodeTaskSlot | null> {
  const key = nodeTaskKeyFor(caller, assignee);

  if (key === null) {
    return null;
  }

  const [existing] = await db.select({ id: localItem.id, status: localItem.status }).from(localItem).where(sql`${localItem.data}->>'key' = ${key}`);

  if (!existing) {
    return { openTaskId: null };
  }

  return JOINABLE_STATUSES.includes(existing.status) ? { openTaskId: existing.id } : null;
}

function nodeTaskKeyFor({ definition, markers }: Pick<OrchestratedCaller, "definition" | "markers">, assignee: string): string | null {
  const target = targetOf(assignee);

  if (!definition || !target || target.scope === "global") {
    return null;
  }

  const node = callNodeFor(definition, markers.flowNodeId, target.kind);

  if (!node) {
    return null;
  }

  const { round } = callRound(definition, markers.flowNodeId, node.id, markers.flowRound ?? 1);

  return flowTaskKey(markers.flowExecutionId, node.id, round);
}
