import { CANCELLED_STATUSES } from "@powerloom/core/src/tasks/taskLooks";
import { OPEN_STATUSES, RESULT_KINDS } from "@powerloom/core/src/tasks/items";
import { flowExecution, localItem, workItem } from "@powerloom/db";
import { and, eq, sql, type SQL } from "drizzle-orm";
import type { RunScope } from "@/models/RunScope";
import { TASK_GROUPS } from "@/models/TaskGroup";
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

// The group of an entry for the All tab's headings (TASK_GROUPS' order, as a number): needs you, working (open with an agent task not held), waiting (open, every agent task held), done, stopped.
function groupRank(group: { waits: SQL; isOpen: SQL; isWorking: SQL; isDone: SQL }): SQL {
  const rank = (name: typeof TASK_GROUPS[number]) => sql.raw(String(TASK_GROUPS.indexOf(name)));

  return sql`(case when ${group.waits} then ${rank("you")} when ${group.isOpen} then (case when ${group.isWorking} then ${rank("working")} else ${rank("waiting")} end) when ${group.isDone} then ${rank("done")} else ${rank("stopped")} end)`;
}

function executionWorking(): SQL {
  return sql`exists (select 1 from local_item w where ${belongsToExecution("w")} and w.assignee <> 'human' and w.status in ('open', 'in-progress') and jsonb_array_length(w.held_by) = 0)`;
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

  return sql`select 'execution' as kind, ${flowExecution.id} as id, ${waitsOnYou()} as waits, (${flowExecution.status} = 'running') as running, ${lastChange()} as last_change, ${executionHasTask("done")} as is_done, ${executionHasTask("cancelled")} as is_cancelled, ${groupRank({ waits: waitsOnYou(), isOpen: sql`${flowExecution.status} = 'running'`, isWorking: executionWorking(), isDone: sql`${flowExecution.status} = 'done'` })} as grp
    from ${flowExecution} where ${and(eq(flowExecution.vault, vault), ...blockConditions(scope, since), ...matches)}`;
}

function outsideEntries(since: Date | null, vault: string, search: string): SQL {
  const matches = search ? [outsideMatches(search)] : [];
  return sql`select 'task' as kind, ${localItem.id} as id, ${outsideWaitsOnYou()} as waits, false as running, ${localItem.updatedAt} as last_change, ${taskIs("done")} as is_done, ${taskIs("cancelled")} as is_cancelled, ${groupRank({ waits: outsideWaitsOnYou(), isOpen: sql`${localItem.status} in (${list(OPEN_STATUSES)})`, isWorking: sql`jsonb_array_length(${localItem.heldBy}) = 0`, isDone: taskIs("done") })} as grp
    from ${localItem} where ${and(...outsideConditions(since, vault), ...matches)}`;
}

/** Every entry the Tasks page could list, one row each (kind, id, what it waits on, its latest change, whether it has a done or cancelled step, and its group): the executions, and without a scope the tasks no flow touched. A search keeps the entries it finds in their title or id. */
export function taskEntries(scope: RunScope | null, since: Date | null, vault: string, search = ""): SQL {
  return scope ? executionEntries(scope, since, vault, search) : sql`${executionEntries(scope, since, vault, search)} union all ${outsideEntries(since, vault, search)}`;
}

/** The entries a pill keeps; All keeps every one. */
export function pillCondition(pill: TaskPill): SQL {
  const conditions: Record<TaskPill, SQL> = { all: sql`true`, you: sql`e.waits`, done: sql`e.is_done`, cancelled: sql`e.is_cancelled` };

  return conditions[pill];
}

/** By group (what needs you, what works, what waits, what is done, what stopped), then the latest change: the order of the page's list. */
export const ENTRY_ORDER = sql`e.grp, e.last_change desc, e.id desc`;
