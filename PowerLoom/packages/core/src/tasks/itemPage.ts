import type { PowerLoomDb } from "@powerloom/db";
import { handoffChatSection } from "../handoffs/renderHandoff";
import { loadHandoffContext } from "../handoffs/handoffContext";
import type { ItemDetail } from "../models/ItemDetail";
import type { ResultSet } from "../models/ResultSet";
import { loadTaskResultSets } from "../results/resultVersions";
import { loadItemDetail } from "./itemDetail";
import { showsHandoff } from "./showsHandoff";

export { showsHandoff };

// One item's page: the item with its uploads, runs and findings, the hand-off it was given (only a structured human
// task shows one) and what its runs wrote, one result set per kind.
export interface ItemPage {
  detail: ItemDetail;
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

  return { detail, handoff, resultSets };
}

// The hand-offs into an item as a person reads them: each sender's package, then how what it waits for closed; null
// when no hand-off touches it.
async function loadHandoff(db: PowerLoomDb, item: ItemDetail["item"]): Promise<string | null> {
  return showsHandoff(item) ? handoffChatSection(await loadHandoffContext(db, item, null)) : null;
}
