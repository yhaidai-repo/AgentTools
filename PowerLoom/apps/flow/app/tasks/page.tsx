import { PERIODS, SPRINT_PERIOD } from "@powerloom/core";
import { AutoRefresh, GRID_REFRESH_MS } from "@powerloom/ui";
import { ExecutionBlockView } from "@/components/ExecutionBlockView";
import { FlowTablesMissing } from "@/components/FlowTablesMissing";
import { FlowTasksFilters } from "@/components/FlowTasksFilters";
import { NoVault } from "@/components/NoVault";
import { loadAgentPalette } from "@/lib/agents";
import { isOpenByDefault } from "@/lib/blockLooks";
import { currentVault } from "@/lib/currentVault";
import { resolveRunScope } from "@/lib/runScope";
import { runsPeriodOf } from "@/lib/runsPeriod";
import { loadTaskBlocks } from "@/lib/taskBlocks";
import { stepAgentsOf } from "@/lib/taskBlockSteps";
import { pillCounts, shownBlocks, taskPillOf } from "@/lib/taskPills";
import type { TasksParams } from "@/models/TasksParams";

export const dynamic = "force-dynamic";

// The current sprint comes from the ADO sync, which flow work does not depend on.
const PERIOD_OPTIONS = PERIODS.filter(({ key }) => key !== SPRINT_PERIOD).map(({ key, label }) => ({ key, label }));

// Flow's tasks: one block per execution, what waits on you first, narrowed by `?flow=<id>` or `?execution=<id>` (a
// chip that removes the scope), the status pills and the period.
export default async function TasksPage({ searchParams }: { searchParams: Promise<TasksParams> }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="Tasks" />;
  }

  const params = await searchParams;
  const scope = await resolveRunScope(params, vault);
  const range = runsPeriodOf(params.range, scope);
  const pill = taskPillOf(params.status);
  const blocks = await loadTaskBlocks(scope, range, vault, stepAgentsOf(await loadAgentPalette()));

  if (!blocks) {
    return <FlowTablesMissing title="Tasks" />;
  }

  const shown = shownBlocks(blocks, pill);

  return (
    <div className="ui-views flow-tasks">
      <div className="page-head">
        <h1>Tasks</h1>
        <AutoRefresh active intervalMs={GRID_REFRESH_MS} />
      </div>
      <FlowTasksFilters pill={pill} counts={pillCounts(blocks)} range={range} periods={scope?.kind === "execution" ? [] : PERIOD_OPTIONS} scope={scope} />
      {shown.length === 0 ? <p className="empty-note">Nothing matches.</p> : shown.map((block) => <ExecutionBlockView key={block.id} block={block} defaultOpen={isOpenByDefault(block.status, scope)} />)}
    </div>
  );
}
