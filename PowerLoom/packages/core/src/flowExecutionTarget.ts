import { flowExecution, localItem, workItem } from "@powerloom/db";
import { eq, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

/** The task an execution runs for, under its own name beside the other local_item reads of a query. */
export const executionTargetTask = alias(localItem, "target_task");

// The PBI an execution runs for: its own, else its target task's. An execution started on a task before the API kept that task's PBI
// (2026-12-04) has none of its own, so it is read through the task when the page loads instead of being migrated.
export function executionPbiId(): SQL<number | null> {
  return sql<number | null>`coalesce(${flowExecution.pbiId}, ${executionTargetTask.pbiId})`;
}

/** The execution that started this one over (the first, if several did); null while none did. The outer id is named in full, so the subquery never reads it as its own. */
export function executionStartedOverAs(): SQL<string | null> {
  return sql<string | null>`(select min(successor.id) from flow_execution successor where successor.started_over_from = "flow_execution"."id")`;
}

/** Joins the execution's target task (executionTargetTask). */
export function joinsTargetTask(): SQL | undefined {
  return eq(executionTargetTask.id, flowExecution.itemId);
}

/** Joins the PBI the execution runs for (executionPbiId) as work_item. */
export function joinsTargetPbi(): SQL | undefined {
  return eq(workItem.adoId, executionPbiId());
}
