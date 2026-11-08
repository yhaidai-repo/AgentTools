import { ExecutionCards } from "@/components/ExecutionCards";
import { FlowTablesMissing } from "@/components/FlowTablesMissing";
import { NoVault } from "@/components/NoVault";
import { loadAgentPalette } from "@/lib/agents";
import { currentVault } from "@/lib/currentVault";
import { latestExecutionViews, listFlowExecutions } from "@/lib/flows";
import { unlessFlowTablesMissing } from "@/lib/flowTables";

export const dynamic = "force-dynamic";

// The vault's executions: each flow that has run is a card on its newest execution, with a tab to the older ones.
// `?flow=<id>` scrolls to that flow's card and highlights it.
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
      <ExecutionCards key={vault} lists={lists} latest={latest} agents={palette.agents} agentOrder={palette.order} focusFlowId={focusFlowId} />
    </div>
  );
}

async function loadExecutions(vault: string) {
  const lists = await listFlowExecutions(vault);

  return { lists, latest: await latestExecutionViews(lists, vault) };
}
