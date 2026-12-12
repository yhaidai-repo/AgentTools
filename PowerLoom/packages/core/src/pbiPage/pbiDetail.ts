import type { UsageStore } from "@agenttools/usage";
import { agentRun, attachment, design, localItem, refinement, vaultCapture, workItem, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, getTableColumns, ne } from "drizzle-orm";
import { loadRunTotals } from "../agentStats/agentTotals";
import { flowExecutionIds } from "../backlog/backlogRows";
import { readChildItems } from "../bugs/childItems";
import { readBug } from "../bugs/bugRecords";
import { latestPbiEstimate } from "../pbiEstimates";
import { pbiRepoEntries } from "../pbiRepos";
import { latestPlan } from "../planning/latestPlan";
import { readPbiPlan } from "../savedSchedule/itemPlan";
import { ATTACHMENT_SUMMARY_COLUMNS } from "../tasks/attachmentColumns";
import { ITEM_ROW_COLUMNS, RUN_ROW_COLUMNS } from "../tasks/rowColumns";
import { pbiCreatedBy } from "./pbiCreatedBy";

// Everything the PBI page shows. The reads go in small groups: the Postgres pool is small and other requests share it.
export async function loadPbiDetail(db: PowerLoomDb, usage: UsageStore, adoId: number) {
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
  const [planned, repos, relations, createdBy, totals] = await Promise.all([
    readPbiPlan(db, pbi.vault, adoId),
    pbiRepoEntries(db, adoId),
    loadRelations(db, adoId, pbi.parentId),
    pbiCreatedBy(db, adoId),
    loadRunTotals(usage, runs),
  ]);

  return { pbi, items, attachments, runs, usage: totals, drafts, repos, refinement: latestRefinement ?? null, plan, design: latestDesign ?? null, estimate, planned, createdBy, ...relations };
}

// Where the PBI sits (user decision 2026-10-09): its parent and bug record when it is a child, its child items.
async function loadRelations(db: PowerLoomDb, adoId: number, parentId: number | null) {
  const [parent] = parentId === null ? [] : await db.select({ adoId: workItem.adoId, title: workItem.title }).from(workItem).where(eq(workItem.adoId, parentId));

  return { parent: parent ?? null, bug: await readBug(db, adoId), children: await readChildItems(db, adoId) };
}

export type PbiDetail = NonNullable<Awaited<ReturnType<typeof loadPbiDetail>>>;
