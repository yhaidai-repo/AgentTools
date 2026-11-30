import { actionOf, CAPABILITY_GROUPS, capabilityOf, WORK_SECTIONS, workSectionOf, type CapabilityGroup, type CapabilityKey, type OwnedAction, type ToolCatalogRow, type ToolConnectionCount, type VaultIntegrations } from "@powerloom/core";
import type { CapabilityTools } from "@/models/CapabilityTools";
import type { ToolSection } from "@/models/ToolSection";
import type { ToolSort } from "@/models/ToolSort";

export const TOOL_SORTS: { key: ToolSort; label: string }[] = [
  { key: "most", label: "Most used" },
  { key: "least", label: "Least used" },
  { key: "name", label: "Name" },
];

// Shown after the sorted groups, in this order, and only when they hold a tool: the vaults' own actions and the owned
// tools are a different kind from the capabilities, and Other is what is left.
const TRAILING: CapabilityKey[] = ["custom", "actions", "other"];

// Links made before the Work group merged "Work items" and "Tasks and flows" still open it.
const RENAMED_GROUPS: Record<string, CapabilityKey> = { workItems: "work", tasks: "work" };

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
 *  calls keep their own order; Custom actions, Actions and Other come last, each only when it holds a tool. */
export function capabilityTools(rows: ToolCatalogRow[], sort: ToolSort, actions: OwnedAction[]): CapabilityTools[] {
  const groups = CAPABILITY_GROUPS.map((group) => toolsOfGroup(group, rows, sort, actions));
  const sorted = groups.filter((group) => !TRAILING.includes(group.key)).sort(ORDERS[sort]);
  const trailing = groups.filter((group) => TRAILING.includes(group.key) && group.tools.length > 0);

  return [...sorted, ...trailing];
}

// The groups that exist only with a vault's integration.
const GROUP_INTEGRATIONS: Partial<Record<CapabilityKey, keyof VaultIntegrations>> = { azureDevOps: "ado", github: "github" };

/** The groups of a vault: Azure DevOps and GitHub only when the vault has the integration (user request 2026-11-30: nothing of an integration a vault lacks), or when calls in the period show it had. */
export function groupsOfVault(groups: CapabilityTools[], integrations: VaultIntegrations): CapabilityTools[] {
  return groups.filter((group) => {
    const integration = GROUP_INTEGRATIONS[group.key];

    return integration === undefined || integrations[integration] || group.calls > 0;
  });
}

/** The owning agent's name of each tool in Actions (an owned grant gives it and no other group claims it), by tool name. */
export function toolOwners(rows: ToolCatalogRow[], actions: OwnedAction[]): Map<string, string> {
  const owned = rows.filter((row) => capabilityOf(row, actions) === "actions").map((row) => [row.name, actionOf(row, actions)?.ownerName] as const);

  return new Map(owned.filter((entry): entry is readonly [string, string] => entry[1] !== undefined));
}

/** The group the URL names (an old key opens its merged group), else the first one that holds a tool (the first when none does), so a view filtered to one agent never opens on an empty group. */
export function selectedGroup(groups: CapabilityTools[], key: string | undefined): CapabilityTools {
  const wanted = key === undefined ? undefined : (RENAMED_GROUPS[key] ?? key);

  return groups.find((group) => group.key === wanted) ?? groups.find((group) => group.tools.length > 0) ?? groups[0];
}

/** The groups in the order of `order` (the keys of the unfiltered view), so filtering by agent does not reshuffle them; a group `order` lacks goes last. */
export function inOrderOf(groups: CapabilityTools[], order: CapabilityKey[]): CapabilityTools[] {
  const rank = (group: CapabilityTools) => (order.includes(group.key) ? order.indexOf(group.key) : order.length);

  return [...groups].sort((left, right) => rank(left) - rank(right));
}

/** The connections each tool reached, by tool name, in the order the query gave (most calls first). */
export function connectionsByTool(counts: ToolConnectionCount[]): Map<string, ToolConnectionCount[]> {
  const byTool = new Map<string, ToolConnectionCount[]>();

  for (const count of counts) {
    byTool.set(count.tool, [...(byTool.get(count.tool) ?? []), count]);
  }

  return byTool;
}

function toolsOfGroup(group: CapabilityGroup, rows: ToolCatalogRow[], sort: ToolSort, actions: OwnedAction[]): CapabilityTools {
  const tools = rows.filter((row) => capabilityOf(row, actions) === group.key).sort((left, right) => ORDERS[sort](left, right) || left.name.localeCompare(right.name));

  return { ...group, calls: tools.reduce((sum, tool) => sum + tool.calls, 0), tools, sections: sectionsOf(group.key, tools) };
}

function sectionsOf(key: CapabilityKey, tools: ToolCatalogRow[]): ToolSection[] {
  if (key !== "work") {
    return tools.length > 0 ? [{ title: null, tools }] : [];
  }

  const sections = WORK_SECTIONS.map((section) => ({ title: section.title, tools: tools.filter((tool) => workSectionOf(tool) === section.key) }));

  return sections.filter((section) => section.tools.length > 0);
}
