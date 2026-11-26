import { agentRun, flowExecution, localItem, type PowerLoomDb } from "@powerloom/db";
import { and, count, eq, inArray, like, ne, notInArray, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { workerNodeIdsOf } from "./flowPermissions";
import { executionTaskConditions, readExecutionSnapshot } from "./flows";
import type { ExecutionWorkerTask } from "./models/ExecutionWorkerTask";
import type { FlowWorkerTask } from "./models/FlowWorkerTask";
import type { OpenWorkerApproval } from "./models/OpenWorkerApproval";
import type { WorkerCallsQuery } from "./models/WorkerCallsQuery";
import { RESULT_KINDS } from "./tasks/items";

// The workers of one execution as the database holds them (PowerLoom Flow, coordinator): the tasks of its worker nodes, the approval
// questions still open, whether a run or a task is one of its own workers, and a signature that changes when any of that does.

// A single-table select leaves a column reference unqualified, which the subquery would read as its own: the outer id is named.
const OUTER_ITEM_ID = sql.raw('"local_item"."id"');
const OUTER_CREATED_BY_RUN = sql.raw('"local_item"."created_by_run"');

const flowNodeId = sql<string>`${localItem.data}->>'flowNodeId'`;

const latestOutcome = sql<string | null>`(select latest.outcome from agent_run latest where latest.item_id = ${OUTER_ITEM_ID} order by latest.id desc limit 1)`;

/** The agent tasks of the execution's worker nodes, oldest first, each with its latest run's outcome, in one query; none without worker nodes. */
export async function readFlowWorkerTasks(db: PowerLoomDb, executionId: string, workerNodeIds: readonly string[]): Promise<FlowWorkerTask[]> {
  if (workerNodeIds.length === 0) {
    return [];
  }

  return db
    .select({ taskId: localItem.id, nodeId: flowNodeId, status: localItem.status, latestOutcome })
    .from(localItem)
    .where(workerTaskConditions(executionId, workerNodeIds))
    .orderBy(localItem.createdAt, localItem.id);
}

/** The execution's worker approval questions a person has not closed yet, oldest first. Only the question's mark names the worker. */
export async function readOpenWorkerApprovals(db: PowerLoomDb, executionId: string): Promise<OpenWorkerApproval[]> {
  return db
    .select({ questionId: localItem.id, workerId: sql<string>`${localItem.data}->'workerApproval'->>'workerId'` })
    .from(localItem)
    .where(and(
      eq(localItem.flowExecutionId, executionId),
      eq(localItem.kind, "question"),
      eq(localItem.assignee, "human"),
      inArray(localItem.status, ["open", "in-progress"]),
      sql`${localItem.data}->'workerApproval'->>'executionId' = ${executionId}`,
    ))
    .orderBy(localItem.createdAt, localItem.id);
}

/** Whether the run is an agent session's worker run asked by a run of one of the execution's tasks. */
export async function isExecutionSessionRun(db: PowerLoomDb, executionId: string, runId: number): Promise<boolean> {
  const caller = alias(agentRun, "caller");
  const [found] = await db
    .select({ id: agentRun.id })
    .from(agentRun)
    .innerJoin(caller, eq(agentRun.parentRunId, caller.id))
    .innerJoin(localItem, eq(caller.itemId, localItem.id))
    .where(and(eq(agentRun.id, runId), eq(localItem.flowExecutionId, executionId)));

  return found !== undefined;
}

/** The task with its PBI and status when it is a task of one of the execution's worker nodes; null otherwise. */
export async function readExecutionWorkerTask(db: PowerLoomDb, executionId: string, taskId: string): Promise<ExecutionWorkerTask | null> {
  const snapshot = await readExecutionSnapshot(db, executionId);
  const workerNodeIds = snapshot ? workerNodeIdsOf(snapshot.definition) : [];

  if (workerNodeIds.length === 0) {
    return null;
  }

  const [found] = await db
    .select({ taskId: localItem.id, pbiId: localItem.pbiId, status: localItem.status })
    .from(localItem)
    .where(and(eq(localItem.id, taskId), workerTaskConditions(executionId, workerNodeIds)));

  return found ?? null;
}

export async function isTaskInProgress(db: PowerLoomDb, taskId: string): Promise<boolean> {
  const [task] = await db.select({ status: localItem.status }).from(localItem).where(eq(localItem.id, taskId));

  return task?.status === "in-progress";
}

/**
 * How many tasks the calling task's runs have made for one worker node in the execution, whatever became of them (a deleted one was a
 * call too). What the current run's own commit chain wrote is left out: a resumed run makes those same calls again.
 */
export async function countWorkerCalls(db: PowerLoomDb, query: WorkerCallsQuery): Promise<number> {
  const [row] = await db
    .select({ calls: count() })
    .from(localItem)
    .where(and(
      eq(localItem.flowExecutionId, query.executionId),
      eq(localItem.parentId, query.callerTaskId),
      like(localItem.assignee, "agent:%"),
      sql`${flowNodeId} = ${query.nodeId}`,
      sql`not exists (select 1 from agent_run made where made.id = ${OUTER_CREATED_BY_RUN} and made.commit_root_run_id = ${query.commitRootRunId})`,
    ));

  return Number(row?.calls ?? 0);
}

/**
 * A text that changes when an agent session of the execution's runs starts or ends, one of its items changes status, or a task
 * saves a decision or its checklist (the record's revision): what the execution page compares to draw Coordination again. One query;
 * null for an execution that is gone.
 */
export async function readCoordinationSignature(db: PowerLoomDb, executionId: string): Promise<string | null> {
  const sessions = sql<string | null>`(select string_agg(worker.id || ':' || worker.outcome, ',' order by worker.id) from agent_run worker join agent_run caller on caller.id = worker.parent_run_id join local_item task on task.id = caller.item_id where task.flow_execution_id = ${executionId})`;
  const items = sql<string | null>`(select string_agg(item.id || ':' || item.status || ':' || coalesce(item.data->'coordination'->>'revision', ''), ',' order by item.id) from local_item item where item.flow_execution_id = ${executionId})`;
  const [row] = await db.select({ sessions, items }).from(flowExecution).where(eq(flowExecution.id, executionId));

  return row ? `${row.sessions ?? ""}|${row.items ?? ""}` : null;
}

// A worker's task is an agent's task of a worker node: not a question or human task it made, and not a result item.
function workerTaskConditions(executionId: string, workerNodeIds: readonly string[]): SQL {
  return and(
    executionTaskConditions([executionId]),
    like(localItem.assignee, "agent:%"),
    notInArray(localItem.kind, RESULT_KINDS),
    ne(localItem.status, "deleted"),
    inArray(flowNodeId, [...workerNodeIds]),
  )!;
}
