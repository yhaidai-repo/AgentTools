import { workItem, type PowerLoomDb } from "@powerloom/db";
import { eq } from "drizzle-orm";
import { workItemUrl } from "../adoLinks";
import { handoffChatSection } from "../handoffs/renderHandoff";
import { loadHandoffContext } from "../handoffs/handoffContext";
import type { ItemDetail } from "../models/ItemDetail";
import type { ResultSet } from "../models/ResultSet";
import { loadTaskResultSets } from "../results/resultVersions";
import { readAdoSettings } from "../settings";
import { loadItemDetail } from "./itemDetail";
import { showsHandoff } from "./showsHandoff";

export { showsHandoff };

// One item's page: the item with its uploads, runs and findings, the hand-off it was given (only a structured human
// task shows one) and what its runs wrote, one result set per kind.
export interface ItemPage {
  detail: ItemDetail;
  /** The PBI the item belongs to, with its page in Azure DevOps when it has one there; null for an item without a PBI. */
  pbi: ItemPbi | null;
  handoff: string | null;
  resultSets: ResultSet[];
}

// Null when the item does not exist.
export async function loadItemPage(db: PowerLoomDb, itemId: string): Promise<ItemPage | null> {
  const detail = await loadItemDetail(db, itemId);

  if (!detail) {
    return null;
  }

  const [handoff, resultSets] = await Promise.all([loadHandoff(db, detail.item), loadTaskResultSets(db, detail.item, detail.runs.map((run) => run.id))]);

  return { detail, pbi: await loadPbi(db, detail.item), handoff, resultSets };
}

export interface ItemPbi {
  adoId: number;
  title: string;
  /** The work item's page in Azure DevOps; null for a PBI made in PowerLoom or without the vault's integration. */
  adoUrl: string | null;
}

async function loadPbi(db: PowerLoomDb, item: ItemDetail["item"]): Promise<ItemPbi | null> {
  if (item.pbiId === null) {
    return null;
  }

  const [row] = await db.select({ adoId: workItem.adoId, title: workItem.title, source: workItem.source }).from(workItem).where(eq(workItem.adoId, item.pbiId));

  return row ? { adoId: row.adoId, title: row.title, adoUrl: workItemUrl(await readAdoSettings(db, item.vault), row) } : null;
}

// The hand-offs into an item as a person reads them: each sender's package, then how what it waits for closed; null
// when no hand-off touches it.
async function loadHandoff(db: PowerLoomDb, item: ItemDetail["item"]): Promise<string | null> {
  return showsHandoff(item) ? handoffChatSection(await loadHandoffContext(db, item, null)) : null;
}
