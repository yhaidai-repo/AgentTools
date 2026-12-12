import { ACCEPT_ANY_FILE } from "@powerloom/attachments/src/limits";
import { loadPbiContextSize, loadPbiPageData } from "@powerloom/core";
import { Panel, PbiPageView, pbiTabOf, type PbiPageActions, type PbiPageHrefs } from "@powerloom/ui";
import { notFound } from "next/navigation";
import { ContinueChat } from "@/components/ContinueChat";
import { NoVault } from "@/components/NoVault";
import { PbiExecutions } from "@/components/PbiExecutions";
import { RunWatch } from "@/components/RunWatch";
import { flowActionContext } from "@/lib/actionContext";
import { loadAgentColors } from "@/lib/agents";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { loadResult } from "@/lib/itemPage";
import { loadPbiExecutions } from "@/lib/pbiExecutions";
import { loadSkillCatalog } from "@/lib/skills";
import { taskHrefs } from "@/lib/taskHrefs";
import { getUsageStore } from "@/lib/usage";
import { pbiUrl } from "@/lib/webUrl";
import { addAttachment, addConfluenceLink, closePbi, deletePbi, loadFromConfluence, planPbi, preparePbi, removeConfluenceLink, reopenPbi, saveBranch, saveRepos, saveSkills, saveUserNotes } from "./actions";

export const dynamic = "force-dynamic";

const ACTIONS: PbiPageActions = {
  addAttachment,
  saveRepos,
  saveSkills,
  saveBranch,
  saveUserNotes,
  addConfluenceLink,
  prepare: preparePbi,
  plan: planPbi,
  close: closePbi,
  reopen: reopenPbi,
  deletePbi,
  loadFromConfluence,
  removeConfluenceLink,
};

const HREFS: PbiPageHrefs = {
  task: taskHrefs,
  attachment: (adoId, attachmentId) => `${pbiUrl(adoId)}/attachments/${attachmentId}`,
  crumbs: (adoId, parent) => [
    { label: "Tasks", href: "/tasks" },
    ...(parent ? [{ label: `PBI-${parent.adoId}`, href: pbiUrl(parent.adoId) }] : []),
    { label: `PBI-${adoId}` },
  ],
};

type SearchParams = Promise<{ tab?: string; problem?: string; v?: string }>;

// One PBI inside Flow: the shared PBI page (PbiPageView, as in Management) with Flow's actions and links, and Flow's own
// Executions panel. A PBI of another vault is not found: every page shows only the vault picked in the web app.
export default async function PbiPage({ params, searchParams }: { params: Promise<{ adoId: string }>; searchParams: SearchParams }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="PBI" />;
  }

  const adoId = Number((await params).adoId);
  const { tab: requestedTab, problem, v } = await searchParams;
  const tab = pbiTabOf(requestedTab);
  const context = flowActionContext();
  const data = await loadPbiPageData(getDb(), getUsageStore(), context, adoId, tab);

  if (!data || data.detail.pbi.vault !== vault) {
    notFound();
  }

  const parts = { accept: ACCEPT_ANY_FILE, continueAction: <ContinueChat target={{ kind: "pbi", adoId }} />, watch: <RunWatch />, agentsSide: tab === "agents" ? <ExecutionsPanel adoId={adoId} vault={vault} /> : undefined };

  return (
    <div className="ui-views">
      <PbiPageView data={data} tab={tab} chosen={v} problem={problem} hrefs={HREFS} actions={ACTIONS} parts={parts} skillCatalog={(await loadSkillCatalog()).skills} agents={await loadAgentColors()} loadResult={loadResult} loadContextSize={() => loadPbiContextSize(getDb(), context.backlogMount, data.detail.pbi)} />
    </div>
  );
}

async function ExecutionsPanel({ adoId, vault }: { adoId: number; vault: string }) {
  return <Panel title="Executions"><PbiExecutions executions={await loadPbiExecutions(adoId, vault)} /></Panel>;
}
