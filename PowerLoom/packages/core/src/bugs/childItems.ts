import { bug, pbiRepo, workItem, type PowerLoomDb } from "@powerloom/db";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { ChildItem } from "../models/ChildItem";
import type { ParentPbi } from "../models/ParentPbi";

// The item's own parent, whatever its depth (work items nest to any depth, user decision 2026-11-11); null for a top-level item
// or one PowerLoom doesn't have.
export async function parentPbi(db: PowerLoomDb, adoId: number): Promise<ParentPbi | null> {
  const row = await readParentPbi(db, adoId);

  return row?.parentId ? readParentPbi(db, row.parentId) : null;
}

// The top of the item's parents: the item itself when it has none. It names the branch the whole tree is planned and built on.
export async function rootPbiId(db: PowerLoomDb, adoId: number): Promise<number> {
  const chain = sql`(with recursive chain as (select ado_id, parent_id, 1 as depth from work_item where ado_id = ${adoId} union all select parent.ado_id, parent.parent_id, chain.depth + 1 from work_item parent join chain on parent.ado_id = chain.parent_id where chain.depth < 50) select ado_id from chain where parent_id is null)`;
  const [root] = await db.select({ adoId: workItem.adoId }).from(workItem).where(inArray(workItem.adoId, chain));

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

// The PBI's child items with their bug source (null for a child that isn't a bug).
export async function readChildItems(db: PowerLoomDb, parentId: number): Promise<ChildItem[]> {
  return db
    .select({
      adoId: workItem.adoId,
      title: workItem.title,
      type: workItem.type,
      source: workItem.source,
      adoState: workItem.adoState,
      pipelineStatus: workItem.pipelineStatus,
      bugSource: bug.source,
    })
    .from(workItem)
    .leftJoin(bug, eq(bug.workItemId, workItem.adoId))
    .where(eq(workItem.parentId, parentId))
    .orderBy(asc(workItem.adoId));
}

// Every work item under the PBI, at any depth.
export async function childIds(db: PowerLoomDb, parentId: number): Promise<number[]> {
  const tree = sql`(with recursive tree as (select ado_id, 1 as depth from work_item where parent_id = ${parentId} union all select child.ado_id, tree.depth + 1 from work_item child join tree on child.parent_id = tree.ado_id where tree.depth < 50) select ado_id from tree)`;
  const rows = await db.select({ adoId: workItem.adoId }).from(workItem).where(inArray(workItem.adoId, tree));

  return rows.map((row) => row.adoId);
}

async function readParentPbi(db: PowerLoomDb, adoId: number): Promise<(ParentPbi & { parentId: number | null }) | null> {
  const [row] = await db
    .select({ adoId: workItem.adoId, title: workItem.title, vault: workItem.vault, pipelineStatus: workItem.pipelineStatus, parentId: workItem.parentId })
    .from(workItem)
    .where(eq(workItem.adoId, adoId));

  return row ?? null;
}
