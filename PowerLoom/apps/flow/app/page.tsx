import { FlowTablesMissing } from "@/components/FlowTablesMissing";
import { NoVault } from "@/components/NoVault";
import { Workspace } from "@/components/Workspace";
import { loadAgentPalette } from "@/lib/agents";
import { currentVault } from "@/lib/currentVault";
import { listFlows } from "@/lib/flows";
import { unlessFlowTablesMissing } from "@/lib/flowTables";
import { agentUrl } from "@/lib/webUrl";

export const dynamic = "force-dynamic";

// The workspace: every flow of the vault as a pipeline on one canvas. `?flow=<id>` opens the view on that pipeline (the
// old /flows/<id> address redirects here).
export default async function WorkspacePage({ searchParams }: { searchParams: Promise<{ flow?: string | string[] }> }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="Flows" />;
  }

  const loaded = await unlessFlowTablesMissing(() => Promise.all([listFlows(vault), loadAgentPalette()]));

  if (!loaded) {
    return <FlowTablesMissing title="Flows" />;
  }

  const [flows, palette] = loaded;
  const { flow } = await searchParams;
  const focusFlowId = typeof flow === "string" && flows.some((candidate) => candidate.id === flow) ? flow : null;
  const agentUrls = Object.fromEntries(palette.agents.map((agent) => [agent.id, agentUrl(agent.id)]));

  return <Workspace key={vault} flows={flows} palette={palette} agentUrls={agentUrls} vault={vault} focusFlowId={focusFlowId} />;
}
