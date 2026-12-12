import { bug, workItem, type PowerLoomDb } from "@powerloom/db";
import { eq, sql, type SQL } from "drizzle-orm";
import type { BacklogRow } from "../models/BacklogRow";
import { itemFactsByPbi, runningExecutionsByPbi, statusChangesByPbi } from "./backlogAggregates";

// Every PBI of the vault with the columns the lists show: the status filter is applied while grouping, so a matching child keeps its parent as context.
// What waits on the user, the running executions and the latest change come from grouped joins of the same query.
// `flowExecutions` asks for each PBI's active flow executions (the Backlog page shows them; pbi.list doesn't need them).
export async function loadBacklogRows(db: PowerLoomDb, vault: string, options: { flowExecutions?: boolean } = {}): Promise<BacklogRow[]> {
  const itemFacts = itemFactsByPbi(db, vault);
  const statusChanges = statusChangesByPbi(db, vault);
  const executions = runningExecutionsByPbi(db, vault);
  const flowExecutions = options.flowExecutions ? sql<string[]>`coalesce(${executions.executionIds}, '[]'::json)` : noFlowExecutions();

  const rows = await db
    .select({
      adoId: workItem.adoId,
      parentId: workItem.parentId,
      title: workItem.title,
      type: workItem.type,
      source: workItem.source,
      adoState: workItem.adoState,
      pipelineStatus: workItem.pipelineStatus,
      iterationPath: workItem.iterationPath,
      assignedTo: workItem.assignedTo,
      priority: workItem.priority,
      openForYou: sql<number>`coalesce(${itemFacts.openForYou}, 0)`,
      findingsToReview: sql<number>`coalesce(${itemFacts.findingsToReview}, 0)`,
      flowExecutions,
      bugSource: bug.source,
      changedAt: sql<string>`greatest(coalesce(${workItem.adoChangedAt}, ${workItem.createdAt}), ${statusChanges.statusChangedAt}, ${itemFacts.itemsChangedAt})`,
    })
    .from(workItem)
    .leftJoin(bug, eq(bug.workItemId, workItem.adoId))
    .leftJoin(itemFacts, eq(itemFacts.pbiId, workItem.adoId))
    .leftJoin(statusChanges, eq(statusChanges.pbiId, workItem.adoId))
    .leftJoin(executions, eq(executions.pbiId, workItem.adoId))
    .where(eq(workItem.vault, vault));

  // Raw SQL hands timestamps over as text.
  return rows.map((row) => ({ ...row, changedAt: new Date(row.changedAt) }));
}

// One PBI's latest change, as the Backlog sorts by it (its page shows it as "Updated").
export async function loadChangedAt(db: PowerLoomDb, adoId: number): Promise<Date> {
  const [row] = await db.select({ at: changedAt() }).from(workItem).where(eq(workItem.adoId, adoId));

  return new Date(row?.at ?? Date.now());
}

// The vault's latest PBI sync: the newest synced_at of its PBIs, as PowerLoom's status counts it (user decision
// 2026-10-18: the Backlog shows its own vault's sync, not any vault's last sync run).
export async function loadLastSyncedAt(db: PowerLoomDb, vault: string): Promise<Date | null> {
  const [row] = await db.select({ at: sql<string | null>`max(${workItem.syncedAt})` }).from(workItem).where(eq(workItem.vault, vault));

  return row?.at ? new Date(row.at) : null;
}

// The running flow executions that have tasks on the PBI (user decision 2026-11-11: Management shows them, its pipeline does not handle
// them; one that finished doesn't mark the PBI for ever), in the query of the PBI's own row, in the order of their numbers. Deleted
// tasks don't count.
export function flowExecutionIds(): SQL<string[]> {
  return sql<string[]>`(SELECT coalesce(json_agg(e.id ORDER BY nullif(regexp_replace(e.id, '\\D', '', 'g'), '')::bigint, e.id), '[]'::json) FROM (SELECT DISTINCT i.flow_execution_id AS id FROM local_item i JOIN flow_execution x ON x.id = i.flow_execution_id WHERE i.pbi_id = ${workItem.adoId} AND i.status <> 'deleted' AND x.status = 'running') e)`;
}

function noFlowExecutions(): SQL<string[]> {
  return sql<string[]>`'[]'::json`;
}

// The latest change in either place: Azure DevOps's own change date, the PBI's status history, or any of its tasks
// and questions changing.
function changedAt(): SQL<string> {
  return sql<string>`greatest(
    coalesce(${workItem.adoChangedAt}, ${workItem.createdAt}),
    (SELECT max(h.at) FROM status_history h WHERE h.entity_kind = 'pbi' AND h.entity_id = ${workItem.adoId}::text),
    (SELECT max(i.updated_at) FROM local_item i WHERE i.pbi_id = ${workItem.adoId})
  )`;
}
