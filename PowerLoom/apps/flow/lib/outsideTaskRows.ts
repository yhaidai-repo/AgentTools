import { NON_TASK_KINDS } from "@powerloom/core";
import { lastRunAt } from "@powerloom/core/src/tasks/taskActivity";
import { localItem } from "@powerloom/db";
import { and, desc, eq, gte, inArray, isNull, ne, notInArray, sql, type SQL } from "drizzle-orm";
import type { TaskOutsideFlowRow } from "@/models/TaskOutsideFlowRow";
import { getDb } from "./db";

// Inside a subquery drizzle may leave the table off a column, which would read the subquery's own id: the outer column
// is named.
const TASK_ID = sql.raw('"local_item"."id"');

// The page's tasks you created that no flow touched (taskEntryPage chose them), the latest change first: only the columns a row shows.
export function loadTaskOutsideFlowRows(taskIds: readonly string[], vault: string): Promise<TaskOutsideFlowRow[]> {
  if (taskIds.length === 0) {
    return Promise.resolve([]);
  }

  return getDb()
    .select({ id: localItem.id, kind: localItem.kind, title: localItem.title, status: localItem.status, assignee: localItem.assignee, heldBy: localItem.heldBy, updatedAt: localItem.updatedAt, lastRunAt: lastRunAt() })
    .from(localItem)
    .where(and(eq(localItem.vault, vault), inArray(localItem.id, [...taskIds])))
    .orderBy(desc(outsideWaitsOnYou()), desc(localItem.updatedAt), desc(localItem.id));
}

// The tasks of the vault (an action, not a question, finding, human task or result; no deleted one; created in the period)
// that the user created (plan AB: what agents create outside a flow shows in Management only) and that no execution created
// (flow_execution_id) or runs for as its target.
export function outsideConditions(since: Date | null, vault: string): SQL[] {
  const period = since ? [gte(localItem.createdAt, since)] : [];

  return [eq(localItem.vault, vault), notInArray(localItem.kind, [...NON_TASK_KINDS]), ne(localItem.status, "deleted"), ...period, createdByUser(), noExecutionCreated(), noExecutionTargets(vault)];
}

function createdByUser(): SQL {
  return sql`${localItem.data}->>'createdBy' = 'user'`;
}

function noExecutionCreated(): SQL {
  return isNull(localItem.flowExecutionId);
}

function noExecutionTargets(vault: string): SQL {
  return sql`not exists (select 1 from flow_execution x where x.item_id = ${TASK_ID} and x.vault = ${vault})`;
}

// The open statuses are core's isOpen; a human task is assigned to "human" (core's isHumanWork).
export function outsideWaitsOnYou(): SQL<boolean> {
  return sql<boolean>`(${localItem.assignee} = 'human' and ${localItem.status} in ('open', 'in-progress'))`;
}
