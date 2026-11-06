import { agentRun, localItem, runResult, type PowerLoomDb } from "@powerloom/db";
import { asc, eq, sql } from "drizzle-orm";
import type { FlowExecutionRun } from "./models/FlowExecutionRun";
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

// Every run of the tasks carrying the execution's id, a task an agent created inside the execution too, oldest first, with
// what each run produced: its run_result (write_result), else the result items it made, and its outputs; in one query.
export async function readFlowExecutionRuns(db: PowerLoomDb, executionId: string): Promise<FlowExecutionRun[]> {
  const rows = await db
    .select({
      runId: agentRun.id,
      agent: agentRun.stage,
      taskId: localItem.id,
      taskTitle: localItem.title,
      flowNodeId: sql<string | null>`${localItem.data}->>'flowNodeId'`,
      outcome: agentRun.outcome,
      error: agentRun.error,
      startedAt: agentRun.startedAt,
      endedAt: agentRun.endedAt,
      outputs: agentRun.outputs,
      resultStatus: runResult.status,
      resultBody: runResult.body,
      resultItemsBody,
    })
    .from(agentRun)
    .innerJoin(localItem, eq(agentRun.itemId, localItem.id))
    .leftJoin(runResult, eq(runResult.runId, agentRun.id))
    .where(eq(sql`${localItem.data}->>'flowExecutionId'`, executionId))
    .orderBy(asc(agentRun.startedAt), asc(agentRun.id));

  return rows.map((row) => ({ ...row, outputs: row.outputs ?? [] }));
}
