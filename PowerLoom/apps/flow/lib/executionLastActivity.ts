import { flowExecution } from "@powerloom/db";
import { sql, type SQL } from "drizzle-orm";

// Inside a subquery drizzle may leave the table off a column, which would read the subquery's own id: the outer column is named.
const EXECUTION_ID = sql.raw('"flow_execution"."id"');

/** A running execution's latest activity: the newest start or end of any run of its tasks, else its own start; null for one that is not running. */
export function lastActivityAt(): SQL<Date | null> {
  return sql<Date | null>`(case when ${flowExecution.status} = 'running' then greatest(${flowExecution.startedAt}, (select max(greatest(r.started_at, r.ended_at)) from agent_run r join local_item t on t.id = r.item_id where t.flow_execution_id = ${EXECUTION_ID})) end)`;
}
