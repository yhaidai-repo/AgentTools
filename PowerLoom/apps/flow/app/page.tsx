import { readScheduleZone, readVaultIntegrations } from "@powerloom/core";
import { FlowTablesMissing } from "@/components/FlowTablesMissing";
import { NoVault } from "@/components/NoVault";
import { Workspace } from "@/components/Workspace";
import { loadAgentPalette } from "@/lib/agents";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { listFlows } from "@/lib/flows";
import { listMailboxChoices } from "@/lib/mailboxes";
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

  const loaded = await unlessFlowTablesMissing(() => Promise.all([listFlows(vault), loadAgentPalette(), listMailboxChoices(vault)]));

  if (!loaded) {
    return <FlowTablesMissing title="Flows" />;
  }

  const [flows, palette, mailboxes] = loaded;
  const integrations = await readVaultIntegrations(getDb(), vault);
  const scheduleZone = await readScheduleZone(getDb(), vault);
  const { flow } = await searchParams;
  const focusFlowId = typeof flow === "string" && flows.some((candidate) => candidate.id === flow) ? flow : null;
  const agentUrls = Object.fromEntries(palette.agents.map((agent) => [agent.id, agentUrl(agent.id)]));

  return <Workspace key={vault} flows={flows} palette={palette} agentUrls={agentUrls} mailboxes={mailboxes} integrations={integrations} scheduleZone={scheduleZone} vault={vault} focusFlowId={focusFlowId} />;
}
