import { NON_TASK_KINDS } from "@powerloom/core";
import { localItem } from "@powerloom/db";
import { and, desc, eq, gte, ne, notInArray, sql, type SQL } from "drizzle-orm";
import type { TaskOutsideFlowRow } from "@/models/TaskOutsideFlowRow";
import { getDb } from "./db";

// As the executions, the latest 100: older tasks stay on Management's Tasks page.
const OUTSIDE_LIMIT = 100;

// Inside a subquery drizzle may leave the table off a column, which would read the subquery's own id: the outer column
// is named.
const TASK_ID = sql.raw('"local_item"."id"');

// The tasks you created that no flow touched, what waits on you first, then the latest change: only the columns a row shows.
export function loadTaskOutsideFlowRows(since: Date | null, vault: string): Promise<TaskOutsideFlowRow[]> {
  return getDb()
    .select({ id: localItem.id, kind: localItem.kind, title: localItem.title, status: localItem.status, assignee: localItem.assignee, heldBy: localItem.heldBy, updatedAt: localItem.updatedAt })
    .from(localItem)
    .where(and(...outsideConditions(since, vault)))
    .orderBy(desc(waitsOnYou()), desc(localItem.updatedAt), desc(localItem.id))
    .limit(OUTSIDE_LIMIT);
}

// The tasks of the vault (an action, not a question, finding, human task or result; no deleted one; created in the period)
// that the user created (plan AB: what agents create outside a flow shows in Management only) and that no execution created
// (data.flowExecutionId) or runs for as its target.
export function outsideConditions(since: Date | null, vault: string): SQL[] {
  const period = since ? [gte(localItem.createdAt, since)] : [];

  return [eq(localItem.vault, vault), notInArray(localItem.kind, [...NON_TASK_KINDS]), ne(localItem.status, "deleted"), ...period, createdByUser(), noExecutionCreated(), noExecutionTargets(vault)];
}

function createdByUser(): SQL {
  return sql`${localItem.data}->>'createdBy' = 'user'`;
}

function noExecutionCreated(): SQL {
  return sql`${localItem.data}->>'flowExecutionId' is null`;
}

function noExecutionTargets(vault: string): SQL {
  return sql`not exists (select 1 from flow_execution x where x.item_id = ${TASK_ID} and x.vault = ${vault})`;
}

// The open statuses are core's isOpen; a human task is assigned to "human" (core's isHumanWork).
function waitsOnYou(): SQL<boolean> {
  return sql<boolean>`(${localItem.assignee} = 'human' and ${localItem.status} in ('open', 'in-progress'))`;
}
