import type { TaskFilter } from "@powerloom/core/src/models/TaskFilter";
import type { TaskRow } from "@powerloom/core/src/models/TaskRow";
import { TASK_PAGE_SIZES } from "@powerloom/core/src/tasks/taskPageSizes";
import { bucketOf, countBy, matchesTask, sortTasks } from "@powerloom/core/src/tasks/taskRows";
import type { ComponentType, ReactNode } from "react";
import { Pager } from "../components/Pager";
import { tasksUrl } from "../lib/tasksUrl";
import type { TaskHrefs } from "../models/TaskHrefs";
import { TaskFilters } from "./TaskFilters";
import { TaskTable } from "./TaskTable";

interface TaskListViewProps {
  /** The tasks the query found for the period and PBI choice; the kind and status are applied here. */
  rows: TaskRow[];
  filter: TaskFilter;
  hrefs: TaskHrefs;
  /** The periods the switch offers. */
  periods: { key: string; label: string }[];
  /** What the app keeps in the address beside the filters (the Flow app's ?flow= or ?execution=). */
  scope?: Record<string, string>;
  /** The app's form around the table: it holds the actions of the ticked rows. */
  SelectionForm: ComponentType<{ children: ReactNode }>;
}

// The Tasks list: the status and kind pills with their counts, the table of the page and its pager. What waits on you
// comes first, then the latest change (user decisions 2026-10-18).
export function TaskListView({ rows: loaded, filter, hrefs, periods, scope = {}, SelectionForm }: TaskListViewProps) {
  const rows = filter.youFirst ? sortTasks(loaded) : loaded;
  const ofKind = rows.filter((row) => filter.kind === "" || row.kind === filter.kind);
  const ofStatus = rows.filter((row) => filter.status === "all" || bucketOf(row) === filter.status);
  const shown = rows.filter((row) => matchesTask(row, filter));
  const pages = Math.max(Math.ceil(shown.length / filter.size), 1);
  const page = Math.min(filter.page, pages);

  return (
    <>
      <TaskFilters filter={filter} total={ofKind.length} buckets={countBy(ofKind, bucketOf)} kinds={withChosenKind(countBy(ofStatus, (row) => row.kind), filter.kind)} periods={periods} scope={scope} />
      {shown.length === 0 ? <p className="empty-note">Nothing matches.</p> : <SelectionForm><TaskTable rows={shown.slice((page - 1) * filter.size, page * filter.size)} hrefs={hrefs} /></SelectionForm>}
      {shown.length > 0 && <Pager page={page} size={filter.size} sizes={TASK_PAGE_SIZES} pages={pages} total={shown.length} noun="tasks" hrefOf={(change) => tasksUrl({ ...filter, page: change.page, size: change.size ?? filter.size }, scope)} />}
    </>
  );
}

// Each pill row counts within the other's choice (the kinds within the chosen status); the chosen kind keeps its pill
// even when the status has none of it, so the choice stays visible.
function withChosenKind(kinds: Map<string, number>, kind: string): Map<string, number> {
  return kind === "" || kinds.has(kind) ? kinds : new Map([...kinds, [kind, 0]]);
}
