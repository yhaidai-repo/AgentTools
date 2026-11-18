import { TASK_PAGE_SIZES } from "@powerloom/core/src/tasks/taskPageSizes";
import { sql } from "drizzle-orm";
import type { RunScope } from "@/models/RunScope";
import type { TaskEntryPage } from "@/models/TaskEntryPage";
import type { TaskEntryRef } from "@/models/TaskEntryRef";
import type { TaskPageParams } from "@/models/TaskPageParams";
import { TASK_PILLS, type TaskPill } from "@/models/TaskPill";
import { getDb } from "./db";
import { groupOfRank } from "./taskGroups";
import { ENTRY_ORDER, pillCondition, taskEntries } from "./taskEntries";

interface PillCountsRow extends Record<string, unknown> {
  all: string;
  you: string;
  done: string;
  cancelled: string;
}

/** The page size the address asks for: one of core's sizes, else the first. */
export function pageSizeOf(requested: string | undefined): number {
  return TASK_PAGE_SIZES.includes(Number(requested)) ? Number(requested) : TASK_PAGE_SIZES[0];
}

/** The pages a list of `total` entries makes; an empty list still has one. */
export function pagesOf(total: number, size: number): number {
  return Math.max(Math.ceil(total / size), 1);
}

/** The requested page (1 without one), held to the last page. */
export function pageOf(requested: string | undefined, pages: number): number {
  return Math.min(Math.max(Number(requested) || 1, 1), pages);
}

// The Tasks page's list, asked of the database one page at a time: first how many entries each pill keeps (one aggregate over
// the scope and the search), then only the chosen pill's entries of the page asked for. The page's blocks and tasks are loaded by id after.
// `olderYou` counts what waits on you before the period starts (the same filters without the period), for the page's hint.
export async function loadTaskEntryPage(scope: RunScope | null, since: Date | null, vault: string, pill: TaskPill, search: string, params: TaskPageParams): Promise<TaskEntryPage> {
  const counts = await loadPillCounts(scope, since, vault, search);
  const size = pageSizeOf(params.size);
  const total = counts.get(pill) ?? 0;
  const pages = pagesOf(total, size);
  const page = pageOf(params.page, pages);

  const olderYou = await loadOlderYouCount(scope, since, vault, search, counts.get("you") ?? 0);

  return { refs: await loadRefs(scope, since, vault, pill, search, size, (page - 1) * size), counts, olderYou, page, size, pages, total };
}

async function loadOlderYouCount(scope: RunScope | null, since: Date | null, vault: string, search: string, inPeriod: number): Promise<number> {
  if (since === null) {
    return 0;
  }

  const result = await getDb().execute<{ you: string } & Record<string, unknown>>(sql`select count(*) as "you" from (${taskEntries(scope, null, vault, search)}) e where e.waits`);

  return Math.max(Number(result.rows[0].you) - inPeriod, 0);
}

async function loadPillCounts(scope: RunScope | null, since: Date | null, vault: string, search: string): Promise<Map<TaskPill, number>> {
  const result = await getDb().execute<PillCountsRow>(sql`select count(*) as "all", count(*) filter (where e.waits) as "you", count(*) filter (where e.is_done) as "done", count(*) filter (where e.is_cancelled) as "cancelled" from (${taskEntries(scope, since, vault, search)}) e`);
  const row = result.rows[0];

  return new Map(TASK_PILLS.map((pill) => [pill, Number(row[pill])]));
}

async function loadRefs(scope: RunScope | null, since: Date | null, vault: string, pill: TaskPill, search: string, limit: number, offset: number): Promise<TaskEntryRef[]> {
  const result = await getDb().execute<{ kind: TaskEntryRef["kind"]; id: string; grp: number } & Record<string, unknown>>(sql`select e.kind, e.id, e.grp from (${taskEntries(scope, since, vault, search)}) e where ${pillCondition(pill)} order by ${ENTRY_ORDER} limit ${limit} offset ${offset}`);

  return result.rows.map((row) => ({ kind: row.kind, id: row.id, group: groupOfRank(Number(row.grp)) }));
}
