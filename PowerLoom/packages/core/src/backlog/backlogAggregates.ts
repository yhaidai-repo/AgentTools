import { flowExecution, localItem, statusHistory, workItem, type PowerLoomDb } from "@powerloom/db";
import { and, eq, isNotNull, ne, sql } from "drizzle-orm";

// What waits on the user per PBI, and when any of its items changed last, in one pass over the vault's items. The same items
// the PBI page calls "needs your action": findings wait for review but hold no agent, so they're counted apart.
export function itemFactsByPbi(db: PowerLoomDb, vault: string) {
  return db
    .select({
      pbiId: localItem.pbiId,
      openForYou: sql<number>`(count(*) filter (where ${localItem.assignee} = 'human' and ${localItem.kind} <> 'finding' and ${localItem.status} in ('open', 'in-progress')))::int`.as("open_for_you"),
      findingsToReview: sql<number>`(count(*) filter (where ${localItem.kind} = 'finding' and ${localItem.status} in ('open', 'in-progress')))::int`.as("findings_to_review"),
      itemsChangedAt: sql<string | null>`max(${localItem.updatedAt})`.as("items_changed_at"),
    })
    .from(localItem)
    .where(and(eq(localItem.vault, vault), isNotNull(localItem.pbiId)))
    .groupBy(localItem.pbiId)
    .as("item_facts");
}

// The newest status change of each PBI of the vault.
export function statusChangesByPbi(db: PowerLoomDb, vault: string) {
  return db
    .select({ pbiId: sql<number>`${workItem.adoId}`.as("status_pbi_id"), statusChangedAt: sql<string | null>`max(${statusHistory.at})`.as("status_changed_at") })
    .from(statusHistory)
    .innerJoin(workItem, sql`${statusHistory.entityId} = ${workItem.adoId}::text`)
    .where(and(eq(statusHistory.entityKind, "pbi"), eq(workItem.vault, vault)))
    .groupBy(workItem.adoId)
    .as("status_changes");
}

// The running flow executions that have tasks on each PBI (deleted tasks don't count), in the order of their numbers.
export function runningExecutionsByPbi(db: PowerLoomDb, vault: string) {
  const running = db
    .selectDistinct({ pbiId: sql<number>`${localItem.pbiId}`.as("execution_pbi_id"), executionId: sql<string>`${localItem.flowExecutionId}`.as("execution_id") })
    .from(localItem)
    .innerJoin(flowExecution, eq(flowExecution.id, localItem.flowExecutionId))
    .where(and(eq(localItem.vault, vault), isNotNull(localItem.pbiId), ne(localItem.status, "deleted"), eq(flowExecution.status, "running")))
    .as("running_executions");

  return db
    .select({ pbiId: running.pbiId, executionIds: sql<string[]>`json_agg(${running.executionId} ORDER BY nullif(regexp_replace(${running.executionId}, '\\D', '', 'g'), '')::bigint, ${running.executionId})`.as("execution_ids") })
    .from(running)
    .groupBy(running.pbiId)
    .as("execution_ids_by_pbi");
}
