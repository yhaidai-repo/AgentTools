import { WORKER_APPROVAL_FIELD, WORKER_APPROVE_OPTION, type FlowMarkers } from "@powerloom/core";
import { localItem, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, sql } from "drizzle-orm";
import type { WorkerApproval } from "./models/WorkerApproval";
import type { WorkerApprovalDecision } from "./models/WorkerApprovalDecision";

const PERSON = "human";

const OPEN_STATUSES = ["open", "in-progress"];

/** The latest approval question of each worker that this node of this execution asked. Only the question's mark scopes it and only the
 *  stored form answer decides it: neither its title nor the text of an answer counts. */
export async function readWorkerApprovals(db: PowerLoomDb, flow: FlowMarkers): Promise<WorkerApproval[]> {
  // No parameters in this expression: DISTINCT ON and ORDER BY must be the same one.
  const workerId = sql<string>`${localItem.data}->'workerApproval'->>'workerId'`;
  const rows = await db
    .selectDistinctOn([workerId], {
      questionId: localItem.id,
      workerId,
      status: localItem.status,
      answeredBy: sql<string | null>`${localItem.data}->'answer'->>'by'`,
      choice: sql<string | null>`${localItem.data}->'answer'->'values'->>${WORKER_APPROVAL_FIELD}::text`,
    })
    .from(localItem)
    .where(and(
      eq(localItem.flowExecutionId, flow.flowExecutionId),
      eq(localItem.kind, "question"),
      eq(localItem.assignee, PERSON),
      sql`${localItem.data}->'workerApproval'->>'executionId' = ${flow.flowExecutionId}`,
      sql`${localItem.data}->'workerApproval'->>'nodeId' = ${flow.flowNodeId}`,
    ))
    .orderBy(workerId, desc(localItem.createdAt), desc(localItem.id));

  return rows.map((row) => ({ workerId: row.workerId, questionId: row.questionId, decision: decisionOf(row) }));
}

// Approved only by a person's own choice of Approve; a dismissal, a deletion or any other close refuses.
function decisionOf(row: { status: string; answeredBy: string | null; choice: string | null }): WorkerApprovalDecision {
  if (OPEN_STATUSES.includes(row.status)) {
    return "open";
  }

  const isApproved = row.status === "answered" && row.answeredBy === PERSON && row.choice === WORKER_APPROVE_OPTION;

  return isApproved ? "approved" : "rejected";
}
