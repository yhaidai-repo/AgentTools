import type { UsageStore } from "@agenttools/usage";
import type { PowerLoomDb } from "@powerloom/db";
import { loadChangedAt } from "../backlog/backlogRows";
import type { ActionContext } from "../models/ActionContext";
import type { PbiPageData } from "../models/PbiPageData";
import type { PbiPageTab } from "../models/PbiPageTab";
import type { ResultSet } from "../models/ResultSet";
import type { UserNotesView } from "../models/UserNotesView";
import { enabledRepos } from "../repos";
import { loadPbiResultSets } from "../results/resultVersions";
import { isOpen } from "../tasks/items";
import { readActiveAdoSettings } from "../vaultIntegrations";
import { loadPbiDetail, type PbiDetail } from "./pbiDetail";
import { loadMetroLine } from "./metroLine";
import { loadUserNotes } from "./userNotes";

// Everything a PBI's page shows in either app, null when there is no such PBI. Each app adds only what is its own. The reads go in
// small groups: the Postgres pool is small and other requests share it.
export async function loadPbiPageData(db: PowerLoomDb, usage: UsageStore, context: ActionContext, adoId: number, tab: PbiPageTab): Promise<PbiPageData | null> {
  const detail = Number.isInteger(adoId) ? await loadPbiDetail(db, usage, adoId) : null;

  if (!detail) {
    return null;
  }

  const [ado, stations, changedAt] = await Promise.all([readActiveAdoSettings(db, detail.pbi.vault), loadMetroLine(db, adoId, detail.pbi.pipelineStatus), loadChangedAt(db, adoId)]);
  const [repoCatalog, resultSets, userNotes] = await Promise.all([loadRepoCatalog(db, detail.pbi.vault), resultSetsOfTab(db, adoId, tab), userNotesOfTab(context, adoId, tab)]);

  return { detail, ado, stations, changedAt, waiting: waitingOn(detail), repoCatalog, resultSets, userNotes };
}

function waitingOn(detail: PbiDetail): number {
  return detail.items.filter((item) => isOpen(item) && item.assignee === "human" && item.kind !== "finding").length;
}

// Repos disabled in Settings aren't listed, so saving never sends one the catalog refuses.
async function loadRepoCatalog(db: PowerLoomDb, vault: string): Promise<string[]> {
  const catalog = await enabledRepos(db, vault);

  return catalog.map((row) => row.name);
}

function resultSetsOfTab(db: PowerLoomDb, adoId: number, tab: PbiPageTab): Promise<ResultSet[] | null> {
  return tab === "agents" ? loadPbiResultSets(db, adoId) : Promise.resolve(null);
}

function userNotesOfTab(context: ActionContext, adoId: number, tab: PbiPageTab): Promise<UserNotesView | null> {
  return tab === "notes" ? loadUserNotes(context, adoId) : Promise.resolve(null);
}
