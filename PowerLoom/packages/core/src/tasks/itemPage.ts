import { workItem, type PowerLoomDb } from "@powerloom/db";
import { eq } from "drizzle-orm";
import { workItemUrl } from "../adoLinks";
import { withKeptRecordings } from "../autotest/keptRecordings";
import { handoffChatSection } from "../handoffs/renderHandoff";
import { loadHandoffContext } from "../handoffs/handoffContext";
import { isHumanTaskData } from "../humanTasks";
import type { ItemDetail } from "../models/ItemDetail";
import type { ItemPbi } from "../models/ItemPbi";
import type { ItemPlan } from "../models/ItemPlan";
import type { ResultSet } from "../models/ResultSet";
import type { StepTargetSources } from "../models/StepTargetSources";
import type { StepTargetView } from "../models/StepTargetView";
import { loadTaskResultSets } from "../results/resultVersions";
import { readTaskPlan } from "../savedSchedule/itemPlan";
import { loadStepTargets } from "../stepTargets/loadStepTargets";
import { readActiveAdoSettings } from "../vaultIntegrations";
import { loadItemDetail } from "./itemDetail";
import { isOpen } from "./items";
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
  /** When the saved schedule has the task's work; null while it holds no time for it. */
  planned: ItemPlan | null;
  /** One entry per step of an open human task whose steps change PowerLoom settings (null for a step that does not); empty for any other item. */
  stepTargets: (StepTargetView | null)[];
}

// Null when the item does not exist. The sources let the controls of a person's task start from the current values; a
// caller that offers none (task.get) gets no controls.
export async function loadItemPage(db: PowerLoomDb, itemId: string, sources: StepTargetSources = {}): Promise<ItemPage | null> {
  const detail = await loadItemDetail(db, itemId);

  if (!detail) {
    return null;
  }

  const [handoff, resultSets, planned, stepTargets] = await Promise.all([loadHandoff(db, detail.item), loadTaskResultSets(db, detail.item, detail.runs.map((run) => run.id)), loadPlan(db, detail.item), loadOpenStepTargets(db, sources, detail.item)]);

  return { detail: { ...detail, item: await withKeptRecordings(db, detail.item) }, pbi: await loadPbi(db, detail.item), handoff, resultSets, planned, stepTargets };
}

// Only a person's open task with a targeted step gets controls; a closed one shows what it changed as text.
async function loadOpenStepTargets(db: PowerLoomDb, sources: StepTargetSources, item: ItemDetail["item"]): Promise<(StepTargetView | null)[]> {
  const hasTarget = isHumanTaskData(item.data) && item.data.steps.some((step) => step.target);

  return item.assignee === "human" && item.kind === "human" && isOpen(item) && hasTarget ? loadStepTargets(db, sources, item) : [];
}

// A PBI's tasks are planned as their PBI, whose page shows the dates.
async function loadPlan(db: PowerLoomDb, item: ItemDetail["item"]): Promise<ItemPlan | null> {
  return item.pbiId === null && item.status !== "deleted" ? readTaskPlan(db, item.vault, item.id) : null;
}

async function loadPbi(db: PowerLoomDb, item: ItemDetail["item"]): Promise<ItemPbi | null> {
  if (item.pbiId === null) {
    return null;
  }

  const [row] = await db.select({ adoId: workItem.adoId, title: workItem.title, source: workItem.source }).from(workItem).where(eq(workItem.adoId, item.pbiId));

  return row ? { adoId: row.adoId, title: row.title, adoUrl: workItemUrl(await readActiveAdoSettings(db, item.vault), row) } : null;
}

// The hand-offs into an item as a person reads them: each sender's package, then how what it waits for closed; null
// when no hand-off touches it.
async function loadHandoff(db: PowerLoomDb, item: ItemDetail["item"]): Promise<string | null> {
  return showsHandoff(item) ? handoffChatSection(await loadHandoffContext(db, item, null)) : null;
}
