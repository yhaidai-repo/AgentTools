import { ACCEPT_ANY_FILE } from "@powerloom/attachments/src/limits";
import { loadPbiContextSize, loadPbiPageData } from "@powerloom/core";
import { PbiPageView, pbiTabOf, type PbiPageActions, type PbiPageHrefs } from "@powerloom/ui";
import { notFound } from "next/navigation";
import { ContinueChat } from "@/components/ContinueChat";
import { RunWatch } from "@/components/RunWatch";
import { webActionContext } from "@/lib/actionContext";
import { backlogMount } from "@/lib/backlogMount";
import { getDb } from "@/lib/db";
import { loadAgentColors } from "@/lib/loadAgentColors";
import { loadResult } from "@/lib/resultContent";
import { loadSkillCatalog } from "@/lib/skills";
import { taskHrefs } from "@/lib/taskHrefs";
import { getUsageStore } from "@/lib/usage";
import { closePbiServerAction, deletePbiAction, planPbiAction, preparePbiAction, reopenPbiServerAction } from "../actions";
import { addAttachment, addConfluenceLink, loadFromConfluence, removeConfluenceLink, saveBranch, saveRepos, saveSkills, saveUserNotes } from "./actions";

export const dynamic = "force-dynamic";

const ACTIONS: PbiPageActions = {
  addAttachment,
  saveRepos,
  saveSkills,
  saveBranch,
  saveUserNotes,
  addConfluenceLink,
  prepare: preparePbiAction,
  plan: planPbiAction,
  close: closePbiServerAction,
  reopen: reopenPbiServerAction,
  deletePbi: deletePbiAction,
  loadFromConfluence,
  removeConfluenceLink,
};

const HREFS: PbiPageHrefs = {
  task: taskHrefs,
  attachment: (adoId, attachmentId) => `/pbis/${adoId}/attachments/${attachmentId}`,
  crumbs: (adoId, parent) => [
    { label: "Backlog", href: `/pbis?focus=${parent?.adoId ?? adoId}` },
    ...(parent ? [{ label: `PBI-${parent.adoId}`, href: `/pbis/${parent.adoId}` }] : []),
    { label: `PBI-${adoId}` },
  ],
};

// `problem`: what New PBI couldn't save with the PBI it created (a repo, a file).
type SearchParams = Promise<{ tab?: string; problem?: string; v?: string }>;

// The shared PBI page (PbiPageView, as in Flow) with the web's actions, links and pieces.
export default async function PbiPage({ params, searchParams }: { params: Promise<{ adoId: string }>; searchParams: SearchParams }) {
  const adoId = Number((await params).adoId);
  const { tab: requestedTab, problem, v } = await searchParams;
  const tab = pbiTabOf(requestedTab);
  const data = await loadPbiPageData(getDb(), getUsageStore(), webActionContext(), adoId, tab);

  if (!data) {
    notFound();
  }

  const parts = { accept: ACCEPT_ANY_FILE, watch: <RunWatch />, continueAction: <ContinueChat target={{ kind: "pbi", adoId }} /> };

  return <PbiPageView data={data} tab={tab} chosen={v} problem={problem} hrefs={HREFS} actions={ACTIONS} parts={parts} skillCatalog={(await loadSkillCatalog()).skills} agents={await loadAgentColors()} loadResult={loadResult} loadContextSize={() => loadPbiContextSize(getDb(), backlogMount(), data.detail.pbi)} />;
}
