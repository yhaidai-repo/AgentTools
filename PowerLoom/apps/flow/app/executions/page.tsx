import { TASK_PAGE_SIZES } from "@powerloom/core/src/tasks/taskPageSizes";
import { AutoRefresh, GRID_REFRESH_MS, Pager } from "@powerloom/ui";
import { ExecutionEntry } from "@/components/ExecutionEntry";
import { FlowTablesMissing } from "@/components/FlowTablesMissing";
import { NoVault } from "@/components/NoVault";
import { loadAgentPalette } from "@/lib/agents";
import { currentVault } from "@/lib/currentVault";
import { executionsUrl } from "@/lib/executionsUrl";
import { loadExecutionRowPage } from "@/lib/executionRows";
import { unlessFlowTablesMissing } from "@/lib/flowTables";
import { webUrl } from "@/lib/webUrl";
import type { TaskPageParams } from "@/models/TaskPageParams";

export const dynamic = "force-dynamic";

// The vault's executions, a plain line each (the flow, what it ran for, how it stands, when it started), waiting for you
// first, then the running ones, then the rest by start; one page at a time (the database returns only that page). A line
// opens the execution, which draws its steps.
export default async function ExecutionsPage({ searchParams }: { searchParams: Promise<TaskPageParams> }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="Executions" />;
  }

  const params = await searchParams;
  const loaded = await unlessFlowTablesMissing(() => loadExecutionRowPage(vault, params));
  const palette = await loadAgentPalette();
  const agentLabels = palette.agents.map((agent) => [agent.id, agent.label] as const);

  if (!loaded) {
    return <FlowTablesMissing title="Executions" />;
  }

  return (
    <div className="ui-views executions-page">
      <div className="page-head">
        <h1>Executions</h1>
        <AutoRefresh active intervalMs={GRID_REFRESH_MS} />
      </div>
      {loaded.rows.length === 0 ? <p className="empty-note">No executions yet</p> : <div className="execution-rows">{loaded.rows.map((row, index) => <ExecutionEntry key={row.id} row={row} previous={loaded.rows[index - 1]} agentLabels={agentLabels} agentColors={palette.colors} webUrl={webUrl()} />)}</div>}
      {loaded.total > 0 && <Pager page={loaded.page} size={loaded.size} sizes={TASK_PAGE_SIZES} pages={loaded.pages} total={loaded.total} noun="executions" hrefOf={(change) => executionsUrl(change.page ?? loaded.page, change.size ?? loaded.size)} />}
    </div>
  );
}
