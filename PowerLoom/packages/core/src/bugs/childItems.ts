import { bug, pbiRepo, workItem, type PowerLoomDb } from "@powerloom/db";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { nestChildItems } from "./nestChildItems";
import { belowItem, topOfChain, WORK_ITEMS } from "../work/itemChain";
import type { ChildItem } from "../models/ChildItem";
import type { NestedChildItem } from "../models/NestedChildItem";
import type { ParentPbi } from "../models/ParentPbi";

// The item's own parent, whatever its depth (work items nest to any depth, user decision 2026-11-11); null for a top-level item
// or one PowerLoom doesn't have.
export async function parentPbi(db: PowerLoomDb, adoId: number): Promise<ParentPbi | null> {
  const parent = alias(workItem, "parent");
  const [row] = await db
    .select({ adoId: parent.adoId, title: parent.title, vault: parent.vault, pipelineStatus: parent.pipelineStatus })
    .from(workItem)
    .innerJoin(parent, eq(parent.adoId, workItem.parentId))
    .where(eq(workItem.adoId, adoId));

  return row ?? null;
}

// The top of the item's parents: the item itself when it has none. It names the branch the whole tree is planned and built on.
export async function rootPbiId(db: PowerLoomDb, adoId: number): Promise<number> {
  const [root] = await db.select({ adoId: workItem.adoId }).from(workItem).where(inArray(workItem.adoId, topOfChain(WORK_ITEMS, adoId)));

  return root?.adoId ?? adoId;
}

// A new child starts from its parent's context (user decision 2026-10-09): the parent's skills and repos, so its
// agents work where the parent's design works.
export async function inheritParentContext(db: PowerLoomDb, childId: number, parentId: number): Promise<void> {
  const [parent] = await db.select({ skills: workItem.skills }).from(workItem).where(eq(workItem.adoId, parentId));
  const repos = await db.select({ repoId: pbiRepo.repoId, source: pbiRepo.source }).from(pbiRepo).where(eq(pbiRepo.pbiId, parentId));
  const hasNoSkills = sql`jsonb_array_length(${workItem.skills}) = 0`;

  await db.update(workItem).set({ skills: parent?.skills ?? [] }).where(and(eq(workItem.adoId, childId), hasNoSkills));

  if (repos.length === 0) {
    return;
  }

  await db.insert(pbiRepo).values(repos.map((row) => ({ pbiId: childId, repoId: row.repoId, source: row.source }))).onConflictDoNothing();
}

const CHILD_COLUMNS = {
  adoId: workItem.adoId,
  title: workItem.title,
  type: workItem.type,
  source: workItem.source,
  adoState: workItem.adoState,
  pipelineStatus: workItem.pipelineStatus,
  bugSource: bug.source,
};

// The PBI's child items with their bug source (null for a child that isn't a bug).
export async function readChildItems(db: PowerLoomDb, parentId: number): Promise<ChildItem[]> {
  return db
    .select(CHILD_COLUMNS)
    .from(workItem)
    .leftJoin(bug, eq(bug.workItemId, workItem.adoId))
    .where(eq(workItem.parentId, parentId))
    .orderBy(asc(workItem.adoId));
}

// Every work item under the PBI at any depth, in tree order with its depth (the Flow app's PBI page lists them nested).
export async function readDescendantItems(db: PowerLoomDb, parentId: number): Promise<NestedChildItem[]> {
  const rows = await db
    .select({ ...CHILD_COLUMNS, parentId: workItem.parentId })
    .from(workItem)
    .leftJoin(bug, eq(bug.workItemId, workItem.adoId))
    .where(inArray(workItem.adoId, belowItem(WORK_ITEMS, parentId)));

  return nestChildItems(parentId, rows);
}

// Every work item under the PBI, at any depth.
export async function childIds(db: PowerLoomDb, parentId: number): Promise<number[]> {
  const rows = await db.select({ adoId: workItem.adoId }).from(workItem).where(inArray(workItem.adoId, belowItem(WORK_ITEMS, parentId)));

  return rows.map((row) => row.adoId);
}
