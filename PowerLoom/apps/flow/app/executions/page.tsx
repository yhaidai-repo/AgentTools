import { ExecutionCards } from "@/components/ExecutionCards";
import { FlowTablesMissing } from "@/components/FlowTablesMissing";
import { NoVault } from "@/components/NoVault";
import { loadAgentPalette } from "@/lib/agents";
import { currentVault } from "@/lib/currentVault";
import { latestExecutionViews, listFlowExecutions } from "@/lib/flows";
import { unlessFlowTablesMissing } from "@/lib/flowTables";

export const dynamic = "force-dynamic";

// The vault's executions: each flow that has run is a card on its newest execution, with a tab to the older ones.
// `?flow=<id>` scrolls to that flow's card and highlights it. The cards keep themselves fresh (useShownExecutions), which the
// Live mark in the heading tells.
export default async function ExecutionsPage({ searchParams }: { searchParams: Promise<{ flow?: string | string[] }> }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="Executions" />;
  }

  const loaded = await unlessFlowTablesMissing(() => Promise.all([loadExecutions(vault), loadAgentPalette()]));

  if (!loaded) {
    return <FlowTablesMissing title="Executions" />;
  }

  const [{ lists, latest }, palette] = loaded;
  const { flow } = await searchParams;
  const focusFlowId = typeof flow === "string" && lists.some((list) => list.flowId === flow) ? flow : null;

  return (
    <div className="ui-views executions-page">
      <div className="page-head">
        <h1>Executions</h1>
        <span className="live" title="Running steps update every 3 s; new executions appear every 30 s">Live</span>
      </div>
      <ExecutionCards key={vault} lists={lists} latest={latest} agents={palette.agents} agentColors={palette.colors} focusFlowId={focusFlowId} />
    </div>
  );
}

async function loadExecutions(vault: string) {
  const lists = await listFlowExecutions(vault);

  return { lists, latest: await latestExecutionViews(lists, vault) };
}
