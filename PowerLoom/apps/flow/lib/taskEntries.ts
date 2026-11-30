import { CANCELLED_STATUSES } from "@powerloom/core/src/tasks/taskLooks";
import { OPEN_STATUSES, RESULT_KINDS } from "@powerloom/core/src/tasks/items";
import { flowExecution, localItem, workItem } from "@powerloom/db";
import { and, eq, sql, type SQL } from "drizzle-orm";
import type { RunScope } from "@/models/RunScope";
import type { TaskPill } from "@/models/TaskPill";
import { outsideConditions, outsideWaitsOnYou } from "./outsideTaskRows";
import { belongsToExecution, blockConditions, lastChange, waitsOnYou, waitsOnYouForWork } from "./taskBlockRows";

const list = (values: readonly string[]): SQL => sql.join(values.map((value) => sql`${value}`), sql`, `);

// An entry has a done (or cancelled) step when one of its tasks is closed like core's taskBucket reads it: closed and not
// one of the cancelled statuses is done.
// Only what the page draws as a row counts: no result item, and no deleted human task (blockStepsOf leaves it out; a deleted agent task still stands for its node).
export function shownAsStep(): SQL {
  return sql`t.kind not in (${list(RESULT_KINDS)}) and not (t.assignee = 'human' and t.status = 'deleted')`;
}

function executionHasTask(closedAs: "done" | "cancelled"): SQL {
  const status = closedAs === "cancelled" ? sql`t.status in (${list(CANCELLED_STATUSES)})` : sql`t.status not in (${list([...OPEN_STATUSES, ...CANCELLED_STATUSES])})`;

  return sql`exists (select 1 from local_item t where ${belongsToExecution("t")} and ${shownAsStep()} and ${status})`;
}

function taskIs(closedAs: "done" | "cancelled"): SQL {
  return closedAs === "cancelled" ? sql`${localItem.status} in (${list(CANCELLED_STATUSES)})` : sql`${localItem.status} not in (${list([...OPEN_STATUSES, ...CANCELLED_STATUSES])})`;
}

/** The text as an `ilike` pattern that finds it anywhere (its own % and _ stay literal). */
export function containing(search: string): string {
  return `%${search.replace(/[\\%_]/g, "\\$&")}%`;
}

// An execution matches by its id, its flow's name, the title of what it runs for and the id or title of any of its tasks (the rows its block shows).
function executionMatches(search: string): SQL {
  const like = containing(search);

  return sql`(${flowExecution.id} ilike ${like}
    or exists (select 1 from flow f where f.id = ${flowExecution.flowId} and f.name ilike ${like})
    or exists (select 1 from local_item m where m.id = ${flowExecution.itemId} and m.status <> 'deleted' and m.title ilike ${like})
    or exists (select 1 from ${workItem} p where p.ado_id = ${flowExecution.pbiId} and p.title ilike ${like})
    or exists (select 1 from local_item t where ${belongsToExecution("t")} and ${shownAsStep()} and (t.id ilike ${like} or t.title ilike ${like})))`;
}

function outsideMatches(search: string): SQL {
  const like = containing(search);

  return sql`(${localItem.id} ilike ${like} or ${localItem.title} ilike ${like})`;
}

function executionEntries(scope: RunScope | null, since: Date | null, vault: string, search: string): SQL {
  const matches = search ? [executionMatches(search)] : [];

  return sql`select 'execution' as kind, ${flowExecution.id} as id, ${waitsOnYou()} as waits, ${waitsOnYouForWork()} as waits_for_work, (${flowExecution.status} = 'running') as running, ${lastChange()} as last_change, ${executionHasTask("done")} as is_done, ${executionHasTask("cancelled")} as is_cancelled
    from ${flowExecution} where ${and(eq(flowExecution.vault, vault), ...blockConditions(scope, since), ...matches)}`;
}

function outsideEntries(since: Date | null, vault: string, search: string): SQL {
  const matches = search ? [outsideMatches(search)] : [];
  return sql`select 'task' as kind, ${localItem.id} as id, ${outsideWaitsOnYou()} as waits, ${outsideWaitsOnYou()} as waits_for_work, false as running, ${localItem.updatedAt} as last_change, ${taskIs("done")} as is_done, ${taskIs("cancelled")} as is_cancelled
    from ${localItem} where ${and(...outsideConditions(since, vault), ...matches)}`;
}

/** Every entry the Tasks page could list, one row each (kind, id, what it waits on, its latest change, and whether it has a done or cancelled step): the executions, and without a scope the tasks no flow touched. A search keeps the entries it finds in their title or id. */
export function taskEntries(scope: RunScope | null, since: Date | null, vault: string, search = ""): SQL {
  return scope ? executionEntries(scope, since, vault, search) : sql`${executionEntries(scope, since, vault, search)} union all ${outsideEntries(since, vault, search)}`;
}

/** The entries a pill keeps; All keeps every one. */
export function pillCondition(pill: TaskPill): SQL {
  const conditions: Record<TaskPill, SQL> = { all: sql`true`, you: sql`e.waits`, done: sql`e.is_done`, cancelled: sql`e.is_cancelled` };

  return conditions[pill];
}

/** The latest change first: the order of the page's list. */
export const ENTRY_ORDER = sql`e.last_change desc, e.id desc`;

/** For you puts what has open work first, then the finished executions that only have an open finding; the latest change first within each. */
export const YOU_ENTRY_ORDER = sql`e.waits_for_work desc, e.last_change desc, e.id desc`;

export function entryOrder(pill: TaskPill): SQL {
  return pill === "you" ? YOU_ENTRY_ORDER : ENTRY_ORDER;
}
