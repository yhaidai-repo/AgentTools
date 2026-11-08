import { PERIODS, taskFilterOf, type TaskFilter } from "@powerloom/core";
import { AutoRefresh, GRID_REFRESH_MS, TaskListView, tasksUrl } from "@powerloom/ui";
import { NoVault } from "@/components/NoVault";
import { ScopeChip } from "@/components/ScopeChip";
import { TaskSelectionForm } from "@/components/TaskSelectionForm";
import { currentVault } from "@/lib/currentVault";
import { resolveRunScope } from "@/lib/runScope";
import { runsPeriodOf } from "@/lib/runsPeriod";
import { loadTaskList } from "@/lib/taskList";
import { taskHrefs } from "@/lib/taskHrefs";
import type { RunScope } from "@/models/RunScope";
import type { TasksParams } from "@/models/TasksParams";

export const dynamic = "force-dynamic";

const PERIOD_OPTIONS = PERIODS.map(({ key, label }) => ({ key, label }));

// Flow's tasks: the tasks of flow executions, what waits on you first, narrowed by `?flow=<id>` or `?execution=<id>` (a
// chip that removes the scope), the status and kind pills, the period and the PBI; Cancel, Re-run and Start over for the
// ticked ones.
export default async function TasksPage({ searchParams }: { searchParams: Promise<TasksParams> }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="Tasks" />;
  }

  const params = await searchParams;
  const scope = await resolveRunScope(params, vault);
  const filter = { ...taskFilterOf(params), range: runsPeriodOf(params.range, scope) };
  const rows = await loadTaskList(scoped(filter, scope), vault, scope?.startedAt);

  return (
    <div className="ui-views">
      <div className="page-head">
        <h1>Tasks</h1>
        <AutoRefresh active intervalMs={GRID_REFRESH_MS} />
      </div>
      {scope && <div className="tab-bar"><ScopeChip kind={scope.kind} label={scope.label} clearHref={tasksUrl(filter)} /></div>}
      <TaskListView rows={rows} filter={filter} hrefs={taskHrefs} periods={scope?.kind === "execution" ? [] : PERIOD_OPTIONS} scope={scope ? { [scope.kind]: scope.id } : {}} SelectionForm={TaskSelectionForm} />
    </div>
  );
}

// Only flow work when no scope is set: the web app's Tasks page lists every task.
function scoped(filter: TaskFilter, scope: RunScope | null): TaskFilter {
  return { ...filter, flowId: scope?.kind === "flow" ? scope.id : undefined, executionId: scope?.kind === "execution" ? scope.id : undefined, flowRunsOnly: true };
}
