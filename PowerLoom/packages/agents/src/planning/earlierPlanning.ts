import { dependsOnOf, latestPlanOf, type SnapshotOwner } from "@powerloom/core";
import { agentRun, handoff, localItem, type PowerLoomDb } from "@powerloom/db";
import { and, eq, or } from "drizzle-orm";
import { IMPLEMENT_TASK_TYPE } from "./commitPlan";
import type { EarlierPlanning } from "./models/EarlierPlanning";

type ItemRow = typeof localItem.$inferSelect;

// What the task's earlier runs left behind, so a re-run that plans nothing new isn't asked for it again. Null when the
// work target's latest plan wasn't made by a run of this task: another task's plan is not this task's to borrow.
export async function loadEarlierPlanning(db: PowerLoomDb, task: ItemRow, owner: SnapshotOwner): Promise<EarlierPlanning | null> {
  if (!(await hasPlanOfThisTask(db, task, owner))) {
    return null;
  }

  const rows = await db.select({ intent: handoff.intent, gate: handoff.gate, toItemId: handoff.toItemId, assignee: localItem.assignee, data: localItem.data })
    .from(handoff).innerJoin(localItem, eq(localItem.id, handoff.toItemId))
    .where(and(eq(handoff.fromTaskId, task.id), or(and(eq(handoff.intent, "review"), eq(handoff.gate, "approve")), eq(localItem.assignee, IMPLEMENT_TASK_TYPE))));

  return {
    reviewIds: rows.filter((row) => row.intent === "review" && row.gate === "approve").map((row) => row.toItemId),
    implementations: rows.filter((row) => row.assignee === IMPLEMENT_TASK_TYPE).map((row) => ({ id: row.toItemId, dependsOn: dependsOnOf(row.data) })),
  };
}

async function hasPlanOfThisTask(db: PowerLoomDb, task: ItemRow, owner: SnapshotOwner): Promise<boolean> {
  const plan = await latestPlanOf(db, owner);

  if (plan?.runId == null) {
    return false;
  }

  const runs = await db.select({ id: agentRun.id }).from(agentRun).where(and(eq(agentRun.id, plan.runId), eq(agentRun.itemId, task.id)));

  return runs.length > 0;
}
