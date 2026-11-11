import { PERIODS, SPRINT_PERIOD } from "@powerloom/core";
import { AutoRefresh, GRID_REFRESH_MS } from "@powerloom/ui";
import Link from "next/link";
import { ExecutionBlockView } from "@/components/ExecutionBlockView";
import { FlowTablesMissing } from "@/components/FlowTablesMissing";
import { FlowTasksFilters } from "@/components/FlowTasksFilters";
import { NoVault } from "@/components/NoVault";
import { OutsideTaskBlock } from "@/components/OutsideTaskBlock";
import { loadAgentPalette } from "@/lib/agents";
import { isOpenByDefault } from "@/lib/blockLooks";
import { currentVault } from "@/lib/currentVault";
import { newTaskUrl, scopedFlowId } from "@/lib/newTask";
import { resolveRunScope } from "@/lib/runScope";
import { runsPeriodOf } from "@/lib/runsPeriod";
import { loadTaskBlocks } from "@/lib/taskBlocks";
import { stepAgentsOf } from "@/lib/taskBlockSteps";
import { tasksPageEntries } from "@/lib/tasksPageEntries";
import { pillCounts, shownBlocks, shownOutside, taskPillOf } from "@/lib/taskPills";
import type { RunScope } from "@/models/RunScope";
import type { TasksPageEntry } from "@/models/TasksPageEntry";
import type { TasksParams } from "@/models/TasksParams";

export const dynamic = "force-dynamic";

// The current sprint comes from the ADO sync, which flow work does not depend on.
const PERIOD_OPTIONS = PERIODS.filter(({ key }) => key !== SPRINT_PERIOD).map(({ key, label }) => ({ key, label }));

// Flow's tasks: one block per execution and one line per task no flow touched (none under a scope), in one list with
// what waits on you first (user decision 2026-11-09: the tasks outside a flow are not grouped), narrowed by
// `?flow=<id>` or `?execution=<id>` (a chip that removes the scope), the status pills and the period.
export default async function TasksPage({ searchParams }: { searchParams: Promise<TasksParams> }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="Tasks" />;
  }

  const params = await searchParams;
  const scope = await resolveRunScope(params, vault);
  const range = runsPeriodOf(params.range, scope);
  const pill = taskPillOf(params.status);
  const loaded = await loadTaskBlocks(scope, range, vault, stepAgentsOf(await loadAgentPalette()));

  if (!loaded) {
    return <FlowTablesMissing title="Tasks" />;
  }

  const shown = shownBlocks(loaded.executions, pill);
  const entries = tasksPageEntries(shown, shownOutside(loaded.outside, pill));

  return (
    <div className="ui-views flow-tasks">
      <div className="page-head">
        <h1>Tasks</h1>
        <AutoRefresh active intervalMs={GRID_REFRESH_MS} />
        <Link className="button page-action" href={newTaskUrl(scopedFlowId(scope))}>New task</Link>
      </div>
      <FlowTasksFilters pill={pill} counts={pillCounts(loaded)} range={range} periods={scope?.kind === "execution" ? [] : PERIOD_OPTIONS} scope={scope} />
      {entries.length === 0 ? <p className="empty-note">Nothing matches.</p> : entries.map((entry) => <EntryView key={entry.key} entry={entry} scope={scope} />)}
    </div>
  );
}

function EntryView({ entry, scope }: { entry: TasksPageEntry; scope: RunScope | null }) {
  if (entry.kind === "execution") {
    return <ExecutionBlockView block={entry.block} defaultOpen={isOpenByDefault(entry.block.status, scope)} />;
  }

  return <OutsideTaskBlock task={entry.task} />;
}
