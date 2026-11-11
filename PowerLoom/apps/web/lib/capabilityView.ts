import { CAPABILITY_GROUPS, capabilityOf, type CapabilityGroup, type ToolCatalogRow, type ToolConnectionCount } from "@powerloom/core";
import type { CapabilityTools } from "@/models/CapabilityTools";
import type { ToolSort } from "@/models/ToolSort";

export const TOOL_SORTS: { key: ToolSort; label: string }[] = [
  { key: "most", label: "Most used" },
  { key: "least", label: "Least used" },
  { key: "name", label: "Name" },
];

const OTHER = "other";

type Ranked = { name: string; calls: number };

const ORDERS: Record<ToolSort, (left: Ranked, right: Ranked) => number> = {
  most: (left, right) => right.calls - left.calls,
  least: (left, right) => left.calls - right.calls,
  name: (left, right) => left.name.localeCompare(right.name),
};

export function toolSortOf(value: string | undefined): ToolSort {
  return TOOL_SORTS.find((sort) => sort.key === value)?.key ?? TOOL_SORTS[0].key;
}

/** The capability groups with their tools, both in the chosen order (groups by their total calls). Groups with equal
 *  calls keep their own order; Other comes last, and only when a tool fits no named group. */
export function capabilityTools(rows: ToolCatalogRow[], sort: ToolSort): CapabilityTools[] {
  const groups = CAPABILITY_GROUPS.map((group) => toolsOfGroup(group, rows, sort));
  const named = groups.filter((group) => group.key !== OTHER).sort(ORDERS[sort]);
  const other = groups.filter((group) => group.key === OTHER && group.tools.length > 0);

  return [...named, ...other];
}

/** The group the URL names, else the first in the chosen order. */
export function selectedGroup(groups: CapabilityTools[], key: string | undefined): CapabilityTools {
  return groups.find((group) => group.key === key) ?? groups[0];
}

/** The connections each tool reached, by tool name, in the order the query gave (most calls first). */
export function connectionsByTool(counts: ToolConnectionCount[]): Map<string, ToolConnectionCount[]> {
  const byTool = new Map<string, ToolConnectionCount[]>();

  for (const count of counts) {
    byTool.set(count.tool, [...(byTool.get(count.tool) ?? []), count]);
  }

  return byTool;
}

function toolsOfGroup(group: CapabilityGroup, rows: ToolCatalogRow[], sort: ToolSort): CapabilityTools {
  const tools = rows.filter((row) => capabilityOf(row) === group.key).sort((left, right) => ORDERS[sort](left, right) || left.name.localeCompare(right.name));

  return { ...group, calls: tools.reduce((sum, tool) => sum + tool.calls, 0), tools };
}
