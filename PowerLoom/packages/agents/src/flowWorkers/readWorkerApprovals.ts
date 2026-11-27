import type { FlowMarkers } from "@powerloom/core";
import { localItem, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { PERMISSION_COLUMNS, permissionDecisionOf } from "../questions/permissionDecision";
import type { WorkerApproval } from "./models/WorkerApproval";

/** The latest approval question of each worker that this node of this execution asked. Only the question's mark scopes it and only the
 *  stored form answer decides it: neither its title nor the text of an answer counts. */
export async function readWorkerApprovals(db: PowerLoomDb, flow: FlowMarkers): Promise<WorkerApproval[]> {
  // No parameters in this expression: DISTINCT ON and ORDER BY must be the same one.
  const workerId = sql<string>`${localItem.data}->'workerApproval'->>'workerId'`;
  const rows = await db
    .selectDistinctOn([workerId], {
      questionId: localItem.id,
      workerId,
      ...PERMISSION_COLUMNS,
    })
    .from(localItem)
    .where(and(
      eq(localItem.flowExecutionId, flow.flowExecutionId),
      eq(localItem.kind, "question"),
      eq(localItem.assignee, "human"),
      sql`${localItem.data}->'workerApproval'->>'executionId' = ${flow.flowExecutionId}`,
      sql`${localItem.data}->'workerApproval'->>'nodeId' = ${flow.flowNodeId}`,
    ))
    .orderBy(workerId, desc(localItem.createdAt), desc(localItem.id));

  return rows.map((row) => ({ workerId: row.workerId, questionId: row.questionId, decision: permissionDecisionOf(row) }));
}
