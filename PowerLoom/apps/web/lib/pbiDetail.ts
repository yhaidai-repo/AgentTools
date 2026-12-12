import { agentRun, attachment, design, localItem, refinement, vaultCapture, workItem } from "@powerloom/db";
import { ATTACHMENT_SUMMARY_COLUMNS, ITEM_ROW_COLUMNS, RUN_ROW_COLUMNS, flowExecutionIds, latestPbiEstimate, latestPlan, loadItemDetail as loadItemDetailOf, loadItemPage as loadItemPageOf, pbiRepoEntries, readBug, readChildItems, readPbiPlan } from "@powerloom/core";
import { and, desc, eq, getTableColumns, ne } from "drizzle-orm";
import { loadRunTotals } from "./agentTotals";
import { getDb } from "./db";
import { pbiCreatedBy } from "./pbiCreatedBy";

// Everything the PBI page shows. The reads go in small groups: the Postgres pool is small and other requests share it.
export async function loadPbiDetail(adoId: number) {
  const db = getDb();
  const [pbi] = await db.select({ ...getTableColumns(workItem), flowExecutions: flowExecutionIds() }).from(workItem).where(eq(workItem.adoId, adoId));

  if (!pbi) {
    return null;
  }

  // Items the user deleted stay in the DB (so agents don't recreate them) but aren't shown.
  const [items, attachments, runs, drafts] = await Promise.all([
    db.select(ITEM_ROW_COLUMNS).from(localItem).where(and(eq(localItem.pbiId, adoId), ne(localItem.status, "deleted"))).orderBy(localItem.id),
    db.select(ATTACHMENT_SUMMARY_COLUMNS).from(attachment).where(eq(attachment.pbiId, adoId)).orderBy(attachment.id),
    db.select(RUN_ROW_COLUMNS).from(agentRun).where(eq(agentRun.pbiId, adoId)).orderBy(desc(agentRun.id)),
    db.select().from(vaultCapture).where(eq(vaultCapture.pbiId, adoId)).orderBy(vaultCapture.id),
  ]);
  const [[latestRefinement], [latestDesign], plan, estimate] = await Promise.all([
    db.select().from(refinement).where(eq(refinement.pbiId, adoId)).orderBy(desc(refinement.version)).limit(1),
    db.select().from(design).where(eq(design.pbiId, adoId)).orderBy(desc(design.version)).limit(1),
    latestPlan(db, adoId),
    latestPbiEstimate(db, adoId),
  ]);
  const [planned, repos, relations, createdBy, usage] = await Promise.all([
    readPbiPlan(db, pbi.vault, adoId),
    pbiRepoEntries(db, adoId),
    loadRelations(adoId, pbi.parentId),
    pbiCreatedBy(db, adoId),
    loadRunTotals(runs),
  ]);

  return { pbi, items, attachments, runs, usage, drafts, repos, refinement: latestRefinement ?? null, plan, design: latestDesign ?? null, estimate, planned, createdBy, ...relations };
}

// Where the PBI sits (user decision 2026-10-09): its parent and bug record when it is a child, its child items.
async function loadRelations(adoId: number, parentId: number | null) {
  const db = getDb();
  const [parent] = parentId === null ? [] : await db.select({ adoId: workItem.adoId, title: workItem.title }).from(workItem).where(eq(workItem.adoId, parentId));

  return { parent: parent ?? null, bug: await readBug(db, adoId), children: await readChildItems(db, adoId) };
}

// One item with its uploads, its runs and its findings (core, shared with task.get) with the web's database.
export function loadItemDetail(itemId: string) {
  return loadItemDetailOf(getDb(), itemId);
}

// One item as its page shows it: the item with its uploads, runs and findings, its hand-off and its result sets.
export function loadItemPage(itemId: string) {
  return loadItemPageOf(getDb(), itemId);
}

export type PbiDetail = NonNullable<Awaited<ReturnType<typeof loadPbiDetail>>>;
export type ItemDetail = NonNullable<Awaited<ReturnType<typeof loadItemDetail>>>;
export type ItemRow = PbiDetail["items"][number];
