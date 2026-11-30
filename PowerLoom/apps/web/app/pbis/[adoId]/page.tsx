import { readActiveAdoSettings } from "@powerloom/core";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { loadChangedAt } from "@/lib/backlogRows";
import { getDb } from "@/lib/db";
import { isOpen } from "@/lib/items";
import { loadPbiDetail } from "@/lib/pbiDetail";
import { loadMetroLine } from "@/lib/pipelineMetro";
import type { Crumb } from "@/models/Crumb";
import { AdoTab } from "./AdoTab";
import { AgentsTab } from "./AgentsTab";
import { NotesTab } from "./NotesTab";
import { PbiHeader } from "./PbiHeader";
import { DEFAULT_PBI_TAB, PBI_TABS, PbiTabs } from "./PbiTabs";
import { GRID_REFRESH_MS } from "@/lib/gridRefresh";

export const dynamic = "force-dynamic";

// `problem`: what New PBI couldn't save with the PBI it created (a repo, a file).
type SearchParams = Promise<{ tab?: string; problem?: string; v?: string }>;

// The header with everything at hand, then three tabs (user decision 2026-10-13; Agents first since 2026-10-18): what
// the agents made of the PBI, the PBI as Azure DevOps has it (Details without the integration), the user's own notes.
export default async function PbiPage({ params, searchParams }: { params: Promise<{ adoId: string }>; searchParams: SearchParams }) {
  const adoId = Number((await params).adoId);
  const { tab: requestedTab, problem, v } = await searchParams;
  const tab = PBI_TABS.find((choice) => choice.key === requestedTab)?.key ?? DEFAULT_PBI_TAB;
  const detail = Number.isInteger(adoId) ? await loadPbiDetail(adoId) : null;

  if (!detail) {
    notFound();
  }

  const ado = await readActiveAdoSettings(getDb(), detail.pbi.vault);
  const [stations, changedAt] = await Promise.all([loadMetroLine(adoId, detail.pbi.pipelineStatus), loadChangedAt(getDb(), adoId)]);
  const waiting = detail.items.filter((item) => isOpen(item) && item.assignee === "human" && item.kind !== "finding").length;
  // The Notes tab has no grid and is where the user types, so it isn't re-rendered under them.
  const isRefreshed = tab !== "notes";

  return (
    <>
      <Breadcrumbs crumbs={crumbsOf(adoId, detail.parent)} />
      <AutoRefresh active={isRefreshed} intervalMs={GRID_REFRESH_MS} />
      {problem && <p className="create-problem">PBI-{adoId} was created, but: {problem} Fix it below.</p>}
      <PbiHeader detail={detail} stations={stations} changedAt={changedAt} ado={ado} />
      <PbiTabs adoId={adoId} active={tab} waiting={waiting} hasAdo={ado !== null} />
      {tab === "agents" && <AgentsTab detail={detail} chosen={v} />}
      {tab === "ado" && <AdoTab detail={detail} ado={ado} />}
      {tab === "notes" && <NotesTab adoId={adoId} />}
    </>
  );
}

// Back to the Backlog at this PBI's row, with the filters you had (user request 2026-10-18); a child shows its parent.
function crumbsOf(adoId: number, parent: { adoId: number } | null): Crumb[] {
  const backlog: Crumb = { label: "Backlog", href: `/pbis?focus=${parent?.adoId ?? adoId}` };
  const parentCrumb: Crumb[] = parent ? [{ label: `PBI-${parent.adoId}`, href: `/pbis/${parent.adoId}` }] : [];

  return [backlog, ...parentCrumb, { label: `PBI-${adoId}` }];
}
