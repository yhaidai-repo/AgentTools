import { cookies } from "next/headers";
import { FlowList } from "@/components/FlowList";
import { FlowTablesMissing } from "@/components/FlowTablesMissing";
import { FlowViewSwitch } from "@/components/FlowViewSwitch";
import { NoVault } from "@/components/NoVault";
import { Workspace } from "@/components/Workspace";
import { loadAgentPalette } from "@/lib/agents";
import { currentVault } from "@/lib/currentVault";
import { FLOW_VIEW_COOKIE, flowViewOf } from "@/lib/flowView";
import { listFlows, listFlowSummaries } from "@/lib/flows";
import { listMailboxChoices } from "@/lib/mailboxes";
import { unlessFlowTablesMissing } from "@/lib/flowTables";
import { agentUrl } from "@/lib/webUrl";

export const dynamic = "force-dynamic";

interface WorkspaceSearchParams {
  flow?: string | string[];
  view?: string | string[];
}

// The Flows page: the vault's flows as a list (the first view) or as pipelines on one canvas. The view is the address's
// (`?view=`), else the one the cookie remembers, so the server renders it first; `?flow=<id>` opens the canvas on that
// pipeline (the old /flows/<id> address redirects here).
export default async function WorkspacePage({ searchParams }: { searchParams: Promise<WorkspaceSearchParams> }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="Flows" />;
  }

  const { flow, view } = await searchParams;
  const remembered = (await cookies()).get(FLOW_VIEW_COOKIE)?.value;
  const shown = flowViewOf(typeof view === "string" ? view : undefined, remembered, typeof flow === "string");

  return shown === "list" ? <FlowsListView vault={vault} /> : <FlowsCanvasView vault={vault} flow={typeof flow === "string" ? flow : undefined} />;
}

async function FlowsListView({ vault }: { vault: string }) {
  const flows = await unlessFlowTablesMissing(() => listFlowSummaries(vault));

  if (!flows) {
    return <FlowTablesMissing title="Flows" />;
  }

  return (
    <div className="ui-views flows-page">
      <div className="page-head">
        <h1>Flows</h1>
        <FlowViewSwitch view="list" />
      </div>
      <FlowList flows={flows} />
    </div>
  );
}

async function FlowsCanvasView({ vault, flow }: { vault: string; flow: string | undefined }) {
  const loaded = await unlessFlowTablesMissing(() => Promise.all([listFlows(vault), loadAgentPalette(), listMailboxChoices(vault)]));

  if (!loaded) {
    return <FlowTablesMissing title="Flows" />;
  }

  const [flows, palette, mailboxes] = loaded;
  const focusFlowId = flow !== undefined && flows.some((candidate) => candidate.id === flow) ? flow : null;
  const agentUrls = Object.fromEntries(palette.agents.map((agent) => [agent.id, agentUrl(agent.id)]));

  return <Workspace key={vault} flows={flows} palette={palette} agentUrls={agentUrls} mailboxes={mailboxes} vault={vault} focusFlowId={focusFlowId} />;
}
