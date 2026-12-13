import { localItem, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, gte, isNull, ne, notInArray, sql, type SQL } from "drizzle-orm";
import { containing } from "../containing";
import { flowScopeConditions } from "../flowScopeConditions";
import { inFinishedExecution } from "../inFinishedExecution";
import type { TaskFilter } from "../models/TaskFilter";
import type { TaskListRow } from "../models/TaskListRow";
import type { TaskRow } from "../models/TaskRow";
import { periodStart } from "../periods";
import { RESULT_KINDS } from "./items";
import { lastRunAt } from "./taskActivity";
import { taskBucketCondition } from "./taskBucketCondition";
import { isPbiId } from "./taskFilterOf";
import { taskListColumns } from "./taskListColumns";
import { taskBucket } from "./taskLooks";

export { TASK_KINDS } from "./taskKinds";
export { bucketOf, countBy, matchesTask, sortTasks } from "./taskRows";

const LIST_LIMIT = 500;

type TaskListFilter = Pick<TaskFilter, "pbi" | "range" | "flowId" | "executionId" | "flowRunsOnly"> & Partial<Pick<TaskFilter, "kind" | "status" | "q">>;

// Every task, question and finding of the vault with activity in the period (changed since it starts), across its PBIs plus those without one (e.g. a chat
// draft's tech-writer task), latest change first. The Tasks page counts its kind and status pills over these and filters them
// itself; a caller that wants one kind or status (task.list) passes it and the query filters. A flow scope (the Flow app's
// lists) narrows them in the same query to the work of one flow, one execution or any execution. An execution lists all its
// tasks, whenever they were created: a flow run claims an existing task for its first node.
export async function loadTaskList(db: PowerLoomDb, filter: TaskListFilter, vault: string): Promise<TaskRow[]> {
  const since = filter.executionId ? null : await periodStart(db, filter.range, vault);

  return db
    .select({ ...taskListColumns(), runs: taskRuns(), lastRunAt: lastRunAt(), inFinishedExecution: inFinishedExecution() })
    .from(localItem)
    .where(and(eq(localItem.vault, vault), ...taskListConditions(filter, since)))
    .orderBy(desc(localItem.updatedAt), desc(localItem.id))
    .limit(LIST_LIMIT);
}

// The row without its body, as task.list answers it (task.get gives the body).
export function toTaskListRow(row: TaskRow): TaskListRow {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    status: row.status,
    bucket: taskBucket(row),
    assignee: row.assignee,
    pbiId: row.pbiId,
    vault: row.vault,
    heldBy: row.heldBy,
    updatedAt: row.updatedAt,
    createdAt: row.createdAt,
    runs: row.runs,
  };
}

// Every run that worked on the item, newest first (agent tasks; questions and findings have none). The column is written
// out: inside a select, drizzle renders it as a bare "id", which the subquery would read as agent_run's own id.
function taskRuns(): SQL<{ id: number; outcome: string }[]> {
  return sql<{ id: number; outcome: string }[]>`(SELECT coalesce(json_agg(json_build_object('id', r.id, 'outcome', r.outcome) ORDER BY r.id DESC), '[]'::json) FROM agent_run r WHERE r.item_id = "local_item"."id")`;
}

// What the list asks of the database: the period (none without a `since`, and none for an execution, whose tasks can be
// older than it), the PBI choice, the flow scope, when asked the kind and the status bucket, and the search text.
export function taskListConditions(filter: TaskListFilter, since: Date | null): SQL[] {
  return [...baseConditions(filter.pbi, filter.executionId ? null : since), ...flowScopeConditions(filter), ...kindAndStatusConditions(filter), ...searchConditions(filter.q)];
}

/** A task matches a search by its id or its title, the text found anywhere in either. */
export function taskTextMatches(search: string): SQL {
  const like = containing(search);

  return sql`(${localItem.id} ilike ${like} or ${localItem.title} ilike ${like})`;
}

function searchConditions(search: string | undefined): SQL[] {
  return search ? [taskTextMatches(search)] : [];
}

function baseConditions(pbiFilter: string, since: Date | null): SQL[] {
  const conditions: SQL[] = [notInArray(localItem.kind, RESULT_KINDS), ne(localItem.status, "deleted"), ...(since ? [gte(localItem.updatedAt, since)] : [])];
  const pbi = pbiCondition(pbiFilter);

  return pbi ? [...conditions, pbi] : conditions;
}

function pbiCondition(pbi: string): SQL | null {
  if (pbi === "none") {
    return isNull(localItem.pbiId);
  }

  return isPbiId(pbi) ? eq(localItem.pbiId, Number(pbi)) : null;
}

function kindAndStatusConditions(filter: Pick<TaskListFilter, "kind" | "status">): SQL[] {
  const kind = filter.kind ? [eq(localItem.kind, filter.kind)] : [];
  const status = filter.status && filter.status !== "all" ? [taskBucketCondition(filter.status)] : [];

  return [...kind, ...status];
}
