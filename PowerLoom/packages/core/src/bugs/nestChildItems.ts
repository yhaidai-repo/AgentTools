import type { ChildItem } from "../models/ChildItem";
import type { NestedChildItem } from "../models/NestedChildItem";

type Below = ChildItem & { parentId: number | null };

/**
 * The items below a PBI in tree order (each item followed by its own children, by id), with their depth. An item the
 * walk has met is not met again, so a parent loop in the data ends instead of running on.
 */
export function nestChildItems(rootId: number, items: readonly Below[]): NestedChildItem[] {
  const met = new Set<number>([rootId]);

  return walk(rootId, 0, childrenByParent(items), met);
}

function childrenByParent(items: readonly Below[]): Map<number | null, Below[]> {
  const byParent = new Map<number | null, Below[]>();

  for (const item of items) {
    byParent.set(item.parentId, [...(byParent.get(item.parentId) ?? []), item]);
  }

  return byParent;
}

function walk(parentId: number, depth: number, byParent: Map<number | null, Below[]>, met: Set<number>): NestedChildItem[] {
  const children = [...(byParent.get(parentId) ?? [])].sort((a, b) => a.adoId - b.adoId);

  return children.flatMap((child) => {
    if (met.has(child.adoId)) {
      return [];
    }

    met.add(child.adoId);

    const { parentId: _parent, ...item } = child;

    return [{ ...item, depth }, ...walk(child.adoId, depth + 1, byParent, met)];
  });
}
