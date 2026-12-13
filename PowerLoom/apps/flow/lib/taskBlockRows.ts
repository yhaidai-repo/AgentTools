import { factProposalSql } from "@powerloom/core/src/facts/factProposalSql";
import { executionStartedOverAs, executionTargetTask } from "@powerloom/core/src/flowExecutionTarget";
import { coordinatorHandOffSql } from "@powerloom/core/src/flowHandOffSql";
import { personItemIdsNamedBy } from "@powerloom/core/src/flows";
import { flow, flowExecution, workItem } from "@powerloom/db";
import { and, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { RunScope } from "@/models/RunScope";
import type { TaskBlockRow } from "@/models/TaskBlockRow";
import type { TaskBlockTask } from "@/models/TaskBlockTask";
import { getDb } from "./db";

// Inside a subquery drizzle may leave the table off a column, which would read the subquery's own id: the outer column
// is named.
const EXECUTION_ID = sql.raw('"flow_execution"."id"');

/** The title of what an execution runs for: its PBI's or target task's; null for a deleted task or one that is gone. */
export function targetTitle(): SQL<string | null> {
  return sql<string | null>`coalesce(case when ${executionTargetTask.status} = 'deleted' then null else ${executionTargetTask.title} end, ${workItem.title})`;
}

/** The execution's target task was deleted: its title is not read. */
export function targetDeleted(): SQL<boolean> {
  return sql<boolean>`coalesce(${executionTargetTask.status} = 'deleted', false)`;
}

// The page's executions (taskEntryPage chose them) in one query: each with its flow's name, its target's title and every
// task it created (with their runs), what waits on you first, then what runs, then the latest change.
export function loadTaskBlockRows(executionIds: readonly string[], vault: string): Promise<TaskBlockRow[]> {
  if (executionIds.length === 0) {
    return Promise.resolve([]);
  }

  return getDb()
    .select({
      id: flowExecution.id,
      flowName: flow.name,
      status: flowExecution.status,
      targetKind: flowExecution.targetKind,
      pbiId: flowExecution.pbiId,
      itemId: flowExecution.itemId,
      targetTitle: targetTitle(),
      targetDeleted: targetDeleted(),
      startedOverAs: executionStartedOverAs(),
      startedAt: flowExecution.startedAt,
      lastChangeAt: lastChange(),
      waitsOnYou: waitsOnYou(),
      definition: flowExecution.definition,
      tasks: executionTasks(),
    })
    .from(flowExecution)
    .innerJoin(flow, eq(flow.id, flowExecution.flowId))
    .leftJoin(executionTargetTask, and(eq(flowExecution.targetKind, "task"), eq(executionTargetTask.id, flowExecution.itemId)))
    .leftJoin(workItem, and(eq(flowExecution.targetKind, "pbi"), eq(workItem.adoId, flowExecution.pbiId)))
    .where(and(eq(flowExecution.vault, vault), inArray(flowExecution.id, [...executionIds])))
    .orderBy(...blockOrder());
}

// An execution scope shows that one execution, whenever it started. Otherwise the period decides (user decision 2026-12-08: the
// period is the last activity): the executions with a start or a change of theirs or of their tasks in it. What waits on you without
// activity in it is counted in the page's hint.
export function blockConditions(scope: RunScope | null, since: Date | null): SQL[] {
  if (scope?.kind === "execution") {
    return [eq(flowExecution.id, scope.id)];
  }

  const period = since ? [sql`(${flowExecution.startedAt} >= ${since.toISOString()}::timestamptz or ${lastChange()} >= ${since.toISOString()}::timestamptz)`] : [];

  return scope?.kind === "flow" ? [eq(flowExecution.flowId, scope.id), ...period] : period;
}

export function blockOrder(): SQL[] {
  return [desc(waitsOnYou()), desc(sql`${flowExecution.status} = 'running'`), desc(lastChange()), desc(flowExecution.id)];
}

// The open statuses are core's isOpen; a human item (task, question, finding) is assigned to "human" (core's isHumanWork). A hand-off the Coordinator decides is not yours to act on.
export function waitsOnYou(): SQL<boolean> {
  return sql<boolean>`(exists (select 1 from local_item h where ${belongsToExecution("h")} and h.assignee = 'human' and h.status in ('open', 'in-progress') and not ${coordinatorHandOffSql("h")}) or ${namesOpenPersonItem()})`;
}

// Whether anything but a finding waits on a person: an open human task, question or approval. Without it a finished execution is in For you only for its findings, and one with only a fact to confirm after the executions with work (a fact proposal holds nothing).
export function waitsOnYouForWork(): SQL<boolean> {
  return sql<boolean>`(exists (select 1 from local_item h where ${belongsToExecution("h")} and h.assignee = 'human' and h.kind <> 'finding' and h.status in ('open', 'in-progress') and not ${factProposalSql("h")} and not ${coordinatorHandOffSql("h")}) or ${namesOpenPersonItem()})`;
}

// An open or blocked agent task of the execution names an open question or human task of a person, wherever that item lives (it may carry no flow_execution_id): core's personItemIdsNamedBy finds the ids.
function namesOpenPersonItem(): SQL<boolean> {
  const named = personItemIdsNamedBy(sql`t.data`, sql`t.held_by`, sql`t.status`);

  return sql<boolean>`exists (select 1 from local_item t, local_item p where ${belongsToExecution("t")} and t.assignee like 'agent:%' and t.status in ('open', 'blocked') and p.id in (${named}) and p.assignee = 'human' and p.status in ('open', 'in-progress') and not ${factProposalSql("p")} and not ${coordinatorHandOffSql("p")})`;
}

// What the execution created and the findings its tasks reported: every item of the execution carries its id (flow_execution_id).
export function belongsToExecution(alias: string): SQL {
  return sql`${sql.raw(alias)}.flow_execution_id = ${EXECUTION_ID}`;
}

// greatest() skips nulls: an execution without tasks or not finished yet still has its start.
export function lastChange(): SQL<Date> {
  return sql<Date>`greatest(${flowExecution.startedAt}, ${flowExecution.finishedAt}, (select max(c.updated_at) from local_item c where c.flow_execution_id = ${EXECUTION_ID}))`;
}

// Every task of the execution, a deleted one too (it still stands for its node, as core's readExecutionTasks reads
// them), and its findings (placed after the node of the task that reported them), oldest first, with only the data keys
// the steps read and its runs newest first.
function executionTasks(): SQL<TaskBlockTask[]> {
  return sql<TaskBlockTask[]>`(select coalesce(json_agg(json_build_object(
    'id', t.id, 'kind', t.kind, 'status', t.status, 'assignee', t.assignee, 'heldBy', t.held_by, 'parentId', t.parent_id, 'title', t.title,
    'nodeId', coalesce(t.data->>'flowNodeId', (select o.data->>'flowNodeId' from local_item o where o.id = t.parent_id and t.kind = 'finding')), 'data', json_build_object('key', t.data->'key', 'dependsOn', t.data->'dependsOn', 'factProposal', ${factProposalSql("t")}, 'coordinatorHandOff', ${coordinatorHandOffSql("t")}),
    'updatedAt', t.updated_at, 'lastRunAt', (select max(greatest(lr.started_at, lr.ended_at)) from agent_run lr where lr.item_id = t.id), 'runs', ${taskRuns()}
  ) order by t.created_at, t.id), '[]'::json) from local_item t where ${belongsToExecution("t")})`;
}

function taskRuns(): SQL {
  return sql`(select coalesce(json_agg(json_build_object('id', r.id, 'outcome', r.outcome) order by r.id desc), '[]'::json) from agent_run r where r.item_id = t.id)`;
}
