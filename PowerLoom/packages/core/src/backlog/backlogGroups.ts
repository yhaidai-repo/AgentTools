import type { BacklogGroup } from "../models/BacklogGroup";
import type { BacklogRow } from "../models/BacklogRow";

// A group is never changed after it is built, so what is worked out from it once holds; sorting asks for it on every compare.
const changedAtOf = new WeakMap<BacklogGroup, number>();
const descendantsOf = new WeakMap<BacklogGroup, BacklogRow[]>();

// Every row under its parent, to any depth, latest change first, then priority (user decision 2026-10-18). A group shows
// when its parent or one of its descendants matches; the children shown are the matching ones and the ancestors of
// matching ones. A row whose parent isn't listed stands on its own. A group sorts by its latest change, its parent's or
// a descendant's.
export function groupBacklogRows(rows: BacklogRow[], matches: (row: BacklogRow) => boolean): BacklogGroup[] {
  const listedIds = new Set(rows.map((row) => row.adoId));
  const childrenOf = rowsByParent(rows);
  const isTopLevel = (row: BacklogRow) => row.parentId === null || !listedIds.has(row.parentId);
  const toGroup = (parent: BacklogRow): BacklogGroup => ({
    parent,
    parentMatches: matches(parent),
    children: shownGroups((childrenOf.get(parent.adoId) ?? []).map(toGroup)),
  });

  return shownGroups(rows.filter(isTopLevel).map(toGroup));
}

// The latest change in the group: a descendant's work moves its PBI up too.
export function groupChangedAt(group: BacklogGroup): Date {
  return new Date(latestChangeOf(group));
}

// Every row under the group's parent, depth first in the order shown.
export function descendantRows(group: BacklogGroup): BacklogRow[] {
  const known = descendantsOf.get(group);

  if (known) {
    return known;
  }

  const descendants = group.children.flatMap((child) => [child.parent, ...descendantRows(child)]);

  descendantsOf.set(group, descendants);

  return descendants;
}

function latestChangeOf(group: BacklogGroup): number {
  const known = changedAtOf.get(group);

  if (known !== undefined) {
    return known;
  }

  const latest = group.children.reduce((max, child) => Math.max(max, latestChangeOf(child)), group.parent.changedAt.getTime());

  changedAtOf.set(group, latest);

  return latest;
}

function rowsByParent(rows: BacklogRow[]): Map<number, BacklogRow[]> {
  const childrenOf = new Map<number, BacklogRow[]>();

  for (const row of rows.filter((candidate) => candidate.parentId !== null)) {
    siblingsOf(childrenOf, row.parentId!).push(row);
  }

  return childrenOf;
}

function siblingsOf(childrenOf: Map<number, BacklogRow[]>, parentId: number): BacklogRow[] {
  const siblings = childrenOf.get(parentId) ?? [];

  childrenOf.set(parentId, siblings);

  return siblings;
}

function shownGroups(groups: BacklogGroup[]): BacklogGroup[] {
  return groups.filter((group) => group.parentMatches || group.children.length > 0).sort(byGroupChange);
}

function byGroupChange(a: BacklogGroup, b: BacklogGroup): number {
  return latestChangeOf(b) - latestChangeOf(a) || byPriority(a.parent, b.parent);
}

// Priority 1 is the highest; a row without one goes last.
function byPriority(a: BacklogRow, b: BacklogRow): number {
  return (a.priority ?? Number.MAX_SAFE_INTEGER) - (b.priority ?? Number.MAX_SAFE_INTEGER);
}
