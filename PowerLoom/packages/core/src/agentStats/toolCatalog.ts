import type { AgentDefinition } from "@agenttools/config";
import type { CatalogTool } from "../models/CatalogTool";
import type { ToolCallCount } from "../models/ToolCallCount";
import type { ToolCallOutcomes } from "../models/ToolCallOutcomes";
import type { OfferedTool } from "../models/OfferedTool";
import type { ToolCatalogRow } from "../models/ToolCatalogRow";
import type { ToolOffer } from "../models/ToolOffer";
import type { VaultActionListing } from "../models/VaultActionListing";
import { BUILT_IN_CATALOG_TOOLS } from "./builtInTools";
import { customActionRows } from "./customActionRows";
import { countsUnderCurrentNames, isFormerName } from "./formerCounts";
import { loggedAccessOf } from "./loggedAccess";
import { CATALOG_TOOLS } from "./toolCatalog.generated";
import { CHAT_HOLDER, holdersOf } from "./toolGrants";

// What gives the tools every agent run has (docs, its PBI, write_result, …); the panel lists them first.
export const EVERY_AGENT = "Every agent";

// A tool that was called but no current run or session has (an older grant, a tool the Azure MCP server named).
export const SEEN_IN_CALLS_ONLY = "Seen in calls only";

const UNKNOWN_TOOL_SUMMARY = "Not in PowerLoom's tool list; seen in runs.";

export { CHAT_HOLDER };

const NO_CALLS: ToolCallOutcomes = { calls: 0, ok: 0, refused: 0, denied: 0, failed: 0, callers: [] };

/** Every tool PowerLoom has (`definitions`: generated from the tool definitions, and the coding CLIs' built-ins), whether or not it was ever offered or
 *  called: the agents whose Config grants it, its parameters and its calls in the period. The vault's own actions come
 *  from the manifests a host loaded (`listing`), held by the agents granted them. Then the tools only offered (the Azure
 *  server's) and any other tool called in the period, which takes its description and parameters from `known`
 *  (readKnownTools). Ordered by what gives it, then by name. */
export function toolCatalog(offers: ToolOffer[], counts: ToolCallCount[], known: OfferedTool[] = [], agents: AgentDefinition[] = [], definitions: readonly CatalogTool[] = [...CATALOG_TOOLS, ...BUILT_IN_CATALOG_TOOLS], listing: VaultActionListing | null = null): ToolCatalogRow[] {
  const sorted = byOfferedAt(offers);
  const newestOffered = new Map(sorted.flatMap((offer) => offer.tools).map((tool) => [tool.name, tool]));
  const rows = new Map(definitions.map((tool) => [tool.name, definedRow(tool, agents)]));
  const lastOffered = new Map(known.map((tool) => [tool.name, tool]));

  customActionRows(listing, agents, newestOffered).forEach((action) => rows.set(action.name, { ...action, kind: null, ...NO_CALLS }));

  const defined = new Set(rows.keys());

  for (const offer of sorted) {
    addOffer(rows, offer, defined);
  }

  for (const count of countsUnderCurrentNames(counts, defined)) {
    addCount(rows, count, lastOffered);
  }

  return [...rows.values()].map((row) => ({ ...row, holders: row.holders.sort() })).sort(bySourceThenName);
}

/** The agents shown for a tool: the ones whose Config grants it, else the ones that called it in the period. */
export function agentsOf(row: ToolCatalogRow): string[] {
  return row.holders.length > 0 ? row.holders : row.callers;
}

export function isOfferedToChats(row: ToolCatalogRow): boolean {
  return row.holders.includes(CHAT_HOLDER);
}

// Oldest first, so the newest offer's source, summary, parameters and annotations are the ones left on each row.
function byOfferedAt(offers: ToolOffer[]): ToolOffer[] {
  return [...offers].sort((left, right) => left.offeredAt.localeCompare(right.offeredAt));
}

function definedRow(tool: CatalogTool, agents: AgentDefinition[]): ToolCatalogRow {
  return { name: tool.name, summary: tool.summary, source: tool.source, kind: null, ...NO_CALLS, holders: holdersOf(tool, agents), parameters: tool.parameters ?? null, annotations: tool.annotations ?? null };
}

// A tool the definitions have is held by the agents its grants name, whatever a run was given; the offers add the others.
function addOffer(rows: Map<string, ToolCatalogRow>, offer: ToolOffer, defined: ReadonlySet<string>): void {
  for (const tool of offer.tools.filter((offered) => !defined.has(offered.name) && !isFormerName(offered.name, defined))) {
    const row = rows.get(tool.name) ?? { ...tool, kind: null, ...NO_CALLS, holders: [], parameters: null, annotations: null };

    rows.set(tool.name, { ...row, ...tool, parameters: tool.parameters ?? row.parameters, annotations: tool.annotations ?? row.annotations, holders: [...new Set([...row.holders, offer.holder])] });
  }
}

function addCount(rows: Map<string, ToolCatalogRow>, count: ToolCallCount, lastOffered: ReadonlyMap<string, OfferedTool>): void {
  const { tool, kind, ...outcomes } = count;
  const row = rows.get(tool) ?? calledOnlyRow(tool, lastOffered.get(tool));

  rows.set(tool, { ...row, kind: row.kind ?? kind, ...outcomes });
}

// No latest run or session has it: it is as it was last offered, if ever, and still listed as seen in calls only.
function calledOnlyRow(name: string, last: OfferedTool | undefined): ToolCatalogRow {
  const calledOnly = { name, summary: last?.summary ?? UNKNOWN_TOOL_SUMMARY, source: SEEN_IN_CALLS_ONLY, kind: null, ...NO_CALLS, holders: [], parameters: last?.parameters ?? null, annotations: last?.annotations ?? null };

  return { ...calledOnly, ...loggedAccessOf(name) };
}

function bySourceThenName(left: ToolCatalogRow, right: ToolCatalogRow): number {
  return sourceRank(left.source) - sourceRank(right.source) || left.source.localeCompare(right.source) || left.name.localeCompare(right.name);
}

// The tools every agent has first, the calls without a holder last.
function sourceRank(source: string): number {
  if (source === EVERY_AGENT) {
    return 0;
  }

  return source === SEEN_IN_CALLS_ONLY ? 2 : 1;
}
