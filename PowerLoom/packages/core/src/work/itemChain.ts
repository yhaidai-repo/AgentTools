import { sql, type SQL } from "drizzle-orm";
import type { ItemTree } from "../models/ItemTree";

export const WORK_ITEMS: ItemTree = { table: sql.raw("work_item"), id: sql.raw("ado_id") };

export const LOCAL_ITEMS: ItemTree = { table: sql.raw("local_item"), id: sql.raw("id") };

// A parent loop in the data (a sync that crossed two items) must not run the recursion forever: a walk never comes back to
// the item it started from, and the depth ends a loop above it.
const MAX_DEPTH = sql.raw("50");

// A subquery of the id at the top of the item's parents (none when the item isn't there or its parents loop).
export function topOfChain(tree: ItemTree, itemId: number | string): SQL {
  const { table, id } = tree;

  return sql`(with recursive chain as (select ${id}, parent_id, 1 as depth from ${table} where ${id} = ${itemId} union select parent.${id}, parent.parent_id, chain.depth + 1 from ${table} parent join chain on parent.${id} = chain.parent_id where chain.depth < ${MAX_DEPTH} and parent.${id} <> ${itemId}) select ${id} from chain where parent_id is null)`;
}

// A subquery of the ids of every item under the parent, at any depth; the parent is never its own descendant.
export function belowItem(tree: ItemTree, parentId: number | string): SQL {
  const { table, id } = tree;

  return sql`(with recursive tree as (select ${id}, 1 as depth from ${table} where parent_id = ${parentId} and ${id} <> ${parentId} union select child.${id}, tree.depth + 1 from ${table} child join tree on child.parent_id = tree.${id} where tree.depth < ${MAX_DEPTH} and child.${id} <> ${parentId}) select ${id} from tree)`;
}

// The item and every item under it, at any depth.
export function itemAndBelow(tree: ItemTree, itemId: number | string): SQL {
  const { table, id } = tree;

  return sql`(select ${id} from ${table} where ${id} = ${itemId} union select ${id} from ${table} where ${id} in ${belowItem(tree, itemId)})`;
}
