import { PERIODS, SPRINT_PERIOD } from "@powerloom/core";
import { TASK_PAGE_SIZES } from "@powerloom/core/src/tasks/taskPageSizes";
import { AutoRefresh, GRID_REFRESH_MS, Pager, tasksUrl } from "@powerloom/ui";
import Link from "next/link";
import { ExecutionBlockView } from "@/components/ExecutionBlockView";
import { FlowTablesMissing } from "@/components/FlowTablesMissing";
import { FlowTasksFilters } from "@/components/FlowTasksFilters";
import { NoVault } from "@/components/NoVault";
import { TaskSearchBox } from "@/components/TaskSearchBox";
import { OutsideTaskBlock } from "@/components/OutsideTaskBlock";
import { loadAgentPalette } from "@/lib/agents";
import { isOpenByDefault } from "@/lib/blockLooks";
import { currentVault } from "@/lib/currentVault";
import { newTaskUrl, scopedFlowId } from "@/lib/newTask";
import { resolveRunScope } from "@/lib/runScope";
import { runsPeriodOf } from "@/lib/runsPeriod";
import { loadTaskBlocks } from "@/lib/taskBlocks";
import { stepAgentsOf } from "@/lib/taskBlockSteps";
import { groupHeading } from "@/lib/taskGroups";
import { taskSearchOf } from "@/lib/taskSearch";
import { tasksPageEntries } from "@/lib/tasksPageEntries";
import { taskPillOf } from "@/lib/taskPills";
import type { TaskPill } from "@/models/TaskPill";
import type { RunScope } from "@/models/RunScope";
import type { TasksPageEntry } from "@/models/TasksPageEntry";
import type { TasksParams } from "@/models/TasksParams";

export const dynamic = "force-dynamic";

// The current sprint comes from the ADO sync, which flow work does not depend on.
const PERIOD_OPTIONS = PERIODS.filter(({ key }) => key !== SPRINT_PERIOD).map(({ key, label }) => ({ key, label }));

// Flow's tasks: one block per execution and one line per task no flow touched (none under a scope), in one list by
// group (needs you, working, waiting, done, stopped; the All tab names them), narrowed by `?flow=<id>` or `?execution=<id>`
// (a chip that removes the scope), the status pills (For you without one, All under a scope), the search (`?q=`, title or id)
// and the period, one page at a time (the database returns only that page's entries).
export default async function TasksPage({ searchParams }: { searchParams: Promise<TasksParams> }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="Tasks" />;
  }

  const params = await searchParams;
  const scope = await resolveRunScope(params, vault);
  const range = runsPeriodOf(params.range, scope);
  const pill = taskPillOf(params.status, scope !== null);
  const search = taskSearchOf(params.q);
  const loaded = await loadTaskBlocks(scope, range, vault, stepAgentsOf(await loadAgentPalette()), pill, search, params);

  if (!loaded) {
    return <FlowTablesMissing title="Tasks" />;
  }

  const { blocks, page } = loaded;
  const entries = tasksPageEntries(page.refs, blocks.executions, blocks.outside);
  const scopeParams: Record<string, string> = scope ? { [scope.kind]: scope.id } : {};

  return (
    <div className="ui-views flow-tasks">
      <div className="page-head">
        <h1>Tasks</h1>
        <AutoRefresh active intervalMs={GRID_REFRESH_MS} />
        <TaskSearchBox search={search} pill={pill} range={range} scope={scope} />
        <Link className="button page-action" href={newTaskUrl(scopedFlowId(scope))}>New item</Link>
      </div>
      <FlowTasksFilters pill={pill} counts={page.counts} search={search} olderYou={page.olderYou} range={range} periods={scope?.kind === "execution" ? [] : PERIOD_OPTIONS} scope={scope} />
      {entries.length === 0 ? <p className="empty-note">Nothing matches.</p> : entries.map((entry, index) => <EntryView key={entry.key} entry={entry} scope={scope} heading={headingOf(entry, entries[index - 1], pill)} />)}
      {page.total > 0 && <Pager page={page.page} size={page.size} sizes={TASK_PAGE_SIZES} pages={page.pages} total={page.total} noun="tasks" hrefOf={(change) => tasksUrl({ status: pill, q: search, range, page: change.page, size: change.size ?? page.size }, scopeParams)} />}
    </div>
  );
}

// The All tab names each group once, over its first entry; the other tabs hold one kind of entry and need no heading.
function headingOf(entry: TasksPageEntry, previous: TasksPageEntry | undefined, pill: TaskPill): string | null {
  return pill === "all" && entry.group !== previous?.group ? groupHeading(entry.group) : null;
}

function EntryView({ entry, scope, heading }: { entry: TasksPageEntry; scope: RunScope | null; heading: string | null }) {
  return (
    <>
      {heading && <h2 className="task-group-head">{heading}</h2>}
      {entry.kind === "execution" ? <ExecutionBlockView block={entry.block} defaultOpen={isOpenByDefault(entry.block.status, scope)} /> : <OutsideTaskBlock task={entry.task} />}
    </>
  );
}
