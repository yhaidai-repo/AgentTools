import { executionPbiId, executionStartedOverAs, executionTargetTask, joinsTargetPbi, joinsTargetTask } from "@powerloom/core/src/flowExecutionTarget";
import { flow, flowExecution, workItem } from "@powerloom/db";
import { and, asc, count, desc, eq, sql, type SQL } from "drizzle-orm";
import type { ExecutionRow } from "@/models/ExecutionRow";
import type { ExecutionRowPage } from "@/models/ExecutionRowPage";
import type { TaskPageParams } from "@/models/TaskPageParams";
import type { ExecutionBadge } from "@/models/ExecutionBadge";
import { getDb } from "./db";
import { loadExecutionBadges } from "./executionBadges";
import { lastActivityAt } from "./executionLastActivity";
import { groupOf, needsYou } from "./executionGroups";
import { pageOf, pagesOf, pageSizeOf } from "./taskEntryPage";
import { targetDeleted, targetTitle } from "./taskBlockRows";
import { targetOf } from "./views";

/** What needs a person first (the ones whose pill says waits for you or blocked), then the running ones, then the rest, each the latest start first: the order of the Executions list. */
export function executionRowOrder(waitingIds: readonly string[]): SQL[] {
  const waiting = waitingIds.length === 0 ? sql`false` : sql`${flowExecution.id} in (${sql.join(waitingIds.map((id) => sql`${id}`), sql`, `)})`;
  const place = sql`(case when ${waiting} then 0 when ${flowExecution.status} = 'running' then 1 else 2 end)`;

  return [asc(place), desc(flowExecution.startedAt), desc(flowExecution.id)];
}

// The Executions page, one page of the vault's executions at a time: how many there are, then only the rows of the page asked for. The
// running executions are few (a flow runs one at a time), so their tasks are read once (one query) for the pill, which also says which wait for you.
export async function loadExecutionRowPage(vault: string, params: TaskPageParams): Promise<ExecutionRowPage> {
  const inVault = eq(flowExecution.vault, vault);
  const [{ total }] = await getDb().select({ total: count() }).from(flowExecution).where(inVault);
  const size = pageSizeOf(params.size);
  const pages = pagesOf(total, size);
  const page = pageOf(params.page, pages);
  const running = await getDb().select({ id: flowExecution.id, status: flowExecution.status }).from(flowExecution).where(and(inVault, eq(flowExecution.status, "running")));
  const badges = await loadExecutionBadges(running);
  const waitingIds = running.filter((execution) => needsYouBadge(badges.get(execution.id))).map((execution) => execution.id);
  const rows = await loadRows(inVault, waitingIds, size, (page - 1) * size);
  const overBadges = await loadExecutionBadges(rows.filter((row) => row.status !== "running"));

  return { rows: rows.map((row) => rowOf(row, (badges.get(row.id) ?? overBadges.get(row.id)) as ExecutionBadge)), page, size, pages, total };
}

function loadRows(inVault: SQL, waitingIds: readonly string[], limit: number, offset: number) {
  return getDb()
    .select({
      id: flowExecution.id,
      flowName: flow.name,
      status: flowExecution.status,
      targetKind: flowExecution.targetKind,
      pbiId: executionPbiId(),
      pbiTitle: workItem.title,
      itemId: flowExecution.itemId,
      targetTitle: targetTitle(),
      targetDeleted: targetDeleted(),
      startedOverAs: executionStartedOverAs(),
      startedAt: flowExecution.startedAt,
      finishedAt: flowExecution.finishedAt,
      lastActivityAt: lastActivityAt(),
    })
    .from(flowExecution)
    .innerJoin(flow, eq(flow.id, flowExecution.flowId))
    .leftJoin(executionTargetTask, joinsTargetTask())
    .leftJoin(workItem, joinsTargetPbi())
    .where(inVault)
    .orderBy(...executionRowOrder(waitingIds))
    .limit(limit)
    .offset(offset);
}

function rowOf(row: Awaited<ReturnType<typeof loadRows>>[number], badge: ExecutionBadge): ExecutionRow {
  return { id: row.id, flowName: row.flowName, status: row.status, badge, target: targetOf(row), pbiId: row.pbiId, pbiTitle: row.pbiTitle, targetTitle: row.targetTitle, targetDeleted: row.targetDeleted, startedOverAs: row.startedOverAs, startedAt: row.startedAt.toISOString(), finishedAt: row.finishedAt?.toISOString() ?? null, lastActivityAt: row.lastActivityAt ? new Date(row.lastActivityAt).toISOString() : null, group: groupOf(badge, row.status === "running") };
}

function needsYouBadge(badge: ExecutionBadge | undefined): boolean {
  return badge !== undefined && needsYou(badge);
}
