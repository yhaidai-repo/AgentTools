import { agentRun, localItem, runResult, type PowerLoomDb } from "@powerloom/db";
import { asc, eq, sql } from "drizzle-orm";
import type { FlowExecutionRun } from "./models/FlowExecutionRun";
import type { FlowRunEstimate } from "./models/FlowRunEstimate";
import { RESULT_KINDS } from "./tasks/items";

// The bodies of the result items (research results, test reports) a run lists among its outputs, joined into one text.
// created_by_run is not used: research results and test reports do not set it.
const resultItemsBody = sql<string | null>`(
  select string_agg(result_item.body, E'\n\n' order by result_item.created_at, result_item.id)
  from local_item as result_item
  where result_item.kind in (${sql.join(RESULT_KINDS.map((kind) => sql`${kind}`), sql`, `)})
    and result_item.body is not null
    and ${agentRun.outputs} @> jsonb_build_array(result_item.id)
)`;

// The task's latest estimate: its own when it has no PBI, else its PBI's.
const latestEstimate = sql<FlowRunEstimate | null>`coalesce(
  (select jsonb_build_object('of', 'task', 'humanHours', task_est.human_hours, 'agentHours', task_est.agent_hours, 'userHours', task_est.user_hours)
   from task_estimate as task_est where task_est.task_id = ${localItem.id} order by task_est.created_at desc, task_est.id desc limit 1),
  (select jsonb_build_object('of', 'pbi', 'humanHours', pbi_est.human_hours, 'agentHours', pbi_est.agent_hours, 'userHours', pbi_est.user_hours)
   from pbi_estimate as pbi_est where pbi_est.pbi_id = ${localItem.pbiId} order by pbi_est.created_at desc, pbi_est.id desc limit 1)
)`;

// The task a run belongs to: its own, or, for a worker's agent session (no task of its own), the first one up the runs that asked (parent_run_id), however
// many sessions deep. `union` instead of `union all` so a loop in the parents would end the walk.
const taskItemId = sql<string | null>`coalesce(${agentRun.itemId}, (
  with recursive asker(parent_run_id, item_id) as (
    select first_asker.parent_run_id, first_asker.item_id from agent_run as first_asker where first_asker.id = ${agentRun.parentRunId}
    union
    select above.parent_run_id, above.item_id from agent_run as above join asker on above.id = asker.parent_run_id where asker.item_id is null
  )
  select item_id from asker where item_id is not null limit 1
))`;

const noBody = sql<string | null>`null`;

const isLiveSession = sql<boolean>`${agentRun.itemId} is null and ${agentRun.parentRunId} is not null`;

// Every run of the tasks carrying the execution's id, a task an agent created inside the execution too, oldest first, with
// what each run produced (its run_result, the result items it made, its outputs) and its task's estimate; in one query.
// A worker's agent session has no task: it belongs to the task of the run that asked, so it is listed and costed with it.
export async function readFlowExecutionRuns(db: PowerLoomDb, executionId: string, { bodies = true }: { bodies?: boolean } = {}): Promise<FlowExecutionRun[]> {
  const rows = await db
    .select({
      runId: agentRun.id,
      agent: agentRun.stage,
      taskId: localItem.id,
      taskTitle: localItem.title,
      flowNodeId: sql<string | null>`${localItem.data}->>'flowNodeId'`,
      parentRunId: agentRun.parentRunId,
      outcome: agentRun.outcome,
      error: agentRun.error,
      startedAt: agentRun.startedAt,
      endedAt: agentRun.endedAt,
      outputs: agentRun.outputs,
      resultStatus: runResult.status,
      resultBody: bodies ? runResult.body : noBody,
      resultItemsBody: bodies ? resultItemsBody : noBody,
      isLiveSession,
      estimate: latestEstimate,
    })
    .from(agentRun)
    .innerJoin(localItem, eq(taskItemId, localItem.id))
    .leftJoin(runResult, eq(runResult.runId, agentRun.id))
    .where(eq(localItem.flowExecutionId, executionId))
    .orderBy(asc(agentRun.startedAt), asc(agentRun.id));

  return rows.map((row) => ({ ...row, outputs: row.outputs ?? [] }));
}
