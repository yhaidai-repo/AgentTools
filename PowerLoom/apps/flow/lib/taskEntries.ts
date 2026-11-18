import { CANCELLED_STATUSES } from "@powerloom/core/src/tasks/taskLooks";
import { OPEN_STATUSES, RESULT_KINDS } from "@powerloom/core/src/tasks/items";
import { flowExecution, localItem } from "@powerloom/db";
import { and, eq, sql, type SQL } from "drizzle-orm";
import type { RunScope } from "@/models/RunScope";
import type { TaskPill } from "@/models/TaskPill";
import { outsideConditions, outsideWaitsOnYou } from "./outsideTaskRows";
import { belongsToExecution, blockConditions, lastChange, waitsOnYou } from "./taskBlockRows";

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

function executionEntries(scope: RunScope | null, since: Date | null, vault: string): SQL {
  return sql`select 'execution' as kind, ${flowExecution.id} as id, ${waitsOnYou()} as waits, (${flowExecution.status} = 'running') as running, ${lastChange()} as last_change, ${executionHasTask("done")} as is_done, ${executionHasTask("cancelled")} as is_cancelled
    from ${flowExecution} where ${and(eq(flowExecution.vault, vault), ...blockConditions(scope, since))}`;
}

function outsideEntries(since: Date | null, vault: string): SQL {
  return sql`select 'task' as kind, ${localItem.id} as id, ${outsideWaitsOnYou()} as waits, false as running, ${localItem.updatedAt} as last_change, ${taskIs("done")} as is_done, ${taskIs("cancelled")} as is_cancelled
    from ${localItem} where ${and(...outsideConditions(since, vault))}`;
}

/** Every entry the Tasks page could list, one row each (kind, id, what it waits on and its latest change, and whether it has a done or cancelled step): the executions, and without a scope the tasks no flow touched. */
export function taskEntries(scope: RunScope | null, since: Date | null, vault: string): SQL {
  return scope ? executionEntries(scope, since, vault) : sql`${executionEntries(scope, since, vault)} union all ${outsideEntries(since, vault)}`;
}

/** The entries a pill keeps; All keeps every one. */
export function pillCondition(pill: TaskPill): SQL {
  const conditions: Record<TaskPill, SQL> = { all: sql`true`, you: sql`e.waits`, done: sql`e.is_done`, cancelled: sql`e.is_cancelled` };

  return conditions[pill];
}

/** What waits on you first, then what runs, then the latest change: the order of the page's list. */
export const ENTRY_ORDER = sql`e.waits desc, e.running desc, e.last_change desc, e.id desc`;
