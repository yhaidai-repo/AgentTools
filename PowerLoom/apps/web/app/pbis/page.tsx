import { loadSprintChoices } from "@powerloom/ado";
import { readActiveAdoSettings, readCurrentSprint, readSyncSettings, type AdoSettings } from "@powerloom/core";
import { pipelineStatus, type PowerLoomDb } from "@powerloom/db";
import { SkeletonPanels } from "@powerloom/ui";
import Link from "next/link";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/AutoRefresh";
import { FocusRow } from "@/components/FocusRow";
import { NoVault } from "@/components/NoVault";
import { Pager } from "@/components/Pager";
import { RememberFilters } from "@/components/RememberFilters";
import { TimeAgo } from "@/components/TimeAgo";
import { groupBacklogRows } from "@/lib/backlogGroups";
import { PAGE_SIZES, pageCount, pageOf, pageSizeOf, slicePage } from "@/lib/backlogPages";
import { backlogUrl } from "@/lib/backlogUrl";
import { loadBacklogRows, loadLastSyncedAt } from "@/lib/backlogRows";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { rememberedParams } from "@/lib/rememberedFilters";
import { sprintName } from "@/lib/sprintProgress";
import type { BacklogRow } from "@/models/BacklogRow";
import type { BacklogView } from "@/models/BacklogView";
import { BacklogForm } from "./BacklogForm";
import { PbiTable } from "./PbiTable";
import { StatusPills } from "./StatusPills";
import { SyncForm } from "./SyncForm";
import { SyncNowButton } from "./SyncNowButton";
import { SyncPbiForm } from "./SyncPbiForm";
import { GRID_REFRESH_MS } from "@/lib/gridRefresh";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ status?: string; page?: string; size?: string; focus?: string }>;

const STATUSES: string[] = pipelineStatus.enumValues;

// Every PBI in PowerLoom, also those the sync no longer pulls (user decision 2026-10-02): status is the only filter.
// Latest change first, paged by PBI group (user decisions 2026-10-18); everything Azure DevOps brings in sits below.
export default async function PbisPage({ searchParams }: { searchParams: SearchParams }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="Backlog" />;
  }

  // Coming back from a PBI only adds `focus`: the remembered filters still apply.
  const { focus: focusParam, ...asked } = await searchParams;
  const params = await rememberedParams("/pbis", asked);
  const statuses = (params.status ?? "").split(",").filter((status) => STATUSES.includes(status));
  const matches = (row: BacklogRow) => statuses.length === 0 || statuses.includes(row.pipelineStatus);
  const db = getDb();
  const ado = await readActiveAdoSettings(db, vault);
  const rows = await loadBacklogRows(db, vault, { flowExecutions: true });
  const groups = groupBacklogRows(rows, matches);
  const size = pageSizeOf(params.size);
  const focus = Number(focusParam) || null;
  const view: BacklogView = { statuses, size, focus, page: pageOf(groups, size, params.page, focus) };

  return (
    <>
      <div className="page-head">
        <h1>Backlog</h1>
        <AutoRefresh active intervalMs={GRID_REFRESH_MS} />
        <Link className="button page-action" href="/pbis/new">New item</Link>
      </div>
      <RememberFilters vault={vault} />
      <div className="backlog-bar">
        <StatusPills rows={rows} statuses={STATUSES} view={view} />
        {ado && <SyncLine db={db} vault={vault} />}
      </div>
      <BacklogForm hasAdo={ado !== null}>
        <PbiTable groups={slicePage(groups, size, view.page)} ado={ado} focus={focus} />
      </BacklogForm>
      {groups.length === 0 ? <p className="empty-note">{ado ? "No PBIs match. Check the status, or sync a sprint." : "No PBIs match. Check the status."}</p> :<Pager page={view.page} size={size} sizes={PAGE_SIZES} pages={pageCount(groups, size)} total={groups.length} noun="PBIs" hrefOf={(change) => backlogUrl({ statuses, size: change.size ?? size, page: change.page })} />}
      {focus !== null && <FocusRow rowId={`pbi-${focus}`} />}
      {ado && <SyncPanels db={db} vault={vault} ado={ado} />}
    </>
  );
}

// Above the table: the sprint the sync pulls, when the vault last synced, and Sync now.
async function SyncLine({ db, vault }: { db: PowerLoomDb; vault: string }) {
  const sync = await readSyncSettings(db, vault);
  const current = await readCurrentSprint(db, vault);
  const lastSynced = await loadLastSyncedAt(db, vault);
  const sprint = sync.sprint === "current" ? current : sync.sprint;

  return (
    <div className="sync-line">
      <span className="dot ok" />
      <span>Sprint {sprint ? sprintName(sprint) : "–"} · synced {lastSynced ? <TimeAgo date={lastSynced} /> : "never"}</span>
      <SyncNowButton sprint={sync.sprint} />
    </div>
  );
}

// Everything Azure DevOps brings in sits together, only with the vault's integration on (user decision 2026-10-06);
// a vault without it shows nothing of it.
function SyncPanels({ db, vault, ado }: { db: PowerLoomDb; vault: string; ado: AdoSettings }) {
  return (
    <>
      <div className="section-label">Sync</div>
      {/* Its sprint list comes from Azure DevOps, which can take seconds: the table above must not wait for it. */}
      <Suspense fallback={<SkeletonPanels count={1} height={160} />}>
        <SyncSection db={db} vault={vault} ado={ado} />
      </Suspense>
    </>
  );
}

async function SyncSection({ db, vault, ado }: { db: PowerLoomDb; vault: string; ado: AdoSettings }) {
  const sync = await readSyncSettings(db, vault);

  return (
    <div className="sync-panel panel">
      <h3>PBI sync</h3>
      <div className="panel-body sync-forms">
        <SyncForm sprint={sync.sprint} options={await loadSprintChoices(ado)} current={await readCurrentSprint(db, vault)} />
        <SyncPbiForm />
      </div>
    </div>
  );
}
