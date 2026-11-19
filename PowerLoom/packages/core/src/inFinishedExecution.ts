import { sql } from "drizzle-orm";

// A column for a select that reads `local_item`: whether the task belongs to a finished execution (done, failed or cancelled), which
// PowerLoom's task Re-run refuses (TaskRerun: that execution's own Re-run reopens the step). In the same query as the rows.
export function inFinishedExecution() {
  return sql<boolean>`exists (select 1 from flow_execution held where held.id = "local_item"."flow_execution_id" and held.status in ('done', 'failed', 'cancelled'))`;
}
