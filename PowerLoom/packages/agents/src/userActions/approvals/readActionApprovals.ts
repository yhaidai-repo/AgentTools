import type { ActionApprovalMark } from "@powerloom/core";
import { localItem, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import { PERMISSION_COLUMNS, permissionDecisionOf } from "../../questions/permissionDecision";
import type { ActionApprovalRecord } from "../models/ActionApprovalRecord";
import type { ApprovalCall } from "../models/ApprovalCall";
import type { ApprovalRequester } from "../models/ApprovalRequester";
import { IS_APPROVAL_USED } from "./approvalUse";

// No parameters in these: DISTINCT ON and ORDER BY must be the same expressions.
const ACTION = sql<string>`${localItem.data}->'actionApproval'->>'action'`;
const INPUT_HASH = sql<string>`${localItem.data}->'actionApproval'->>'inputHash'`;
const BUILD_KEY = sql<string>`${localItem.data}->'actionApproval'->>'buildKey'`;

/** The latest approval question the requester asked about each action, input and build in its vault; with `call`, about that one. */
export async function readActionApprovals(db: PowerLoomDb, requester: ApprovalRequester, call?: ApprovalCall): Promise<ActionApprovalRecord[]> {
  const rows = await db
    .selectDistinctOn([ACTION, INPUT_HASH, BUILD_KEY], {
      questionId: localItem.id,
      ...PERMISSION_COLUMNS,
      isUsed: IS_APPROVAL_USED,
      mark: sql<ActionApprovalMark>`${localItem.data}->'actionApproval'`,
    })
    .from(localItem)
    .where(and(...askedBy(requester), ...(call ? aboutCall(call) : [])))
    .orderBy(ACTION, INPUT_HASH, BUILD_KEY, desc(localItem.createdAt), desc(localItem.id));

  return rows.map((row) => ({ questionId: row.questionId, decision: permissionDecisionOf(row), isUsed: row.isUsed, mark: row.mark }));
}

function askedBy({ actor, vault, taskId, chatSessionId }: ApprovalRequester): SQL[] {
  return [
    eq(localItem.vault, vault),
    eq(localItem.kind, "question"),
    eq(localItem.assignee, "human"),
    sql`${localItem.data}->'actionApproval'->>'vault' = ${vault}`,
    sql`${localItem.data}->'actionApproval'->>'requester' = ${actor}`,
    ...(taskId ? [sql`${localItem.data}->'actionApproval'->>'taskId' = ${taskId}`] : []),
    ...(chatSessionId ? [sql`${localItem.data}->'actionApproval'->>'chatSessionId' = ${chatSessionId}`] : []),
  ];
}

function aboutCall({ action, inputHash }: ApprovalCall): SQL[] {
  return [sql`${ACTION} = ${action.name}`, sql`${INPUT_HASH} = ${inputHash}`, sql`${BUILD_KEY} = ${action.buildKey ?? ""}`];
}
