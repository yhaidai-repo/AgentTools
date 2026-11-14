import type { ToolCallCount } from "../models/ToolCallCount";
import type { ToolCallOutcomes } from "../models/ToolCallOutcomes";
import type { OfferedTool } from "../models/OfferedTool";
import type { ToolCatalogRow } from "../models/ToolCatalogRow";
import type { ToolOffer } from "../models/ToolOffer";
import { TOOL_EFFECTS } from "./toolEffects.generated";

// What gives the tools every agent run has (docs, its PBI, write_result, …); the panel lists them first.
export const EVERY_AGENT = "Every agent";

// A tool that was called but no current run or session has (an older grant, a tool the Azure MCP server named).
export const SEEN_IN_CALLS_ONLY = "Seen in calls only";

// The holder of the chats' offer, the agents' CHAT_AGENT_ID: what it holds is exposed to chats over PowerLoom's MCP server.
export const CHAT_HOLDER = "chat";

const NO_CALLS: ToolCallOutcomes = { calls: 0, ok: 0, refused: 0, denied: 0, failed: 0, callers: [] };

/** Every tool the runs and chats were given, plus any other tool called in the period: who has it, its parameters and
 *  its calls in the period; a tool only called takes its description and parameters from `known` (readKnownTools).
 *  Whether it reads, writes or deletes comes from its definition (TOOL_EFFECTS), else from its offer. Ordered by what
 *  gives it, then by name. */
export function toolCatalog(offers: ToolOffer[], counts: ToolCallCount[], known: OfferedTool[] = []): ToolCatalogRow[] {
  const rows = new Map<string, ToolCatalogRow>();
  const lastOffered = new Map(known.map((tool) => [tool.name, tool]));

  for (const offer of byOfferedAt(offers)) {
    addOffer(rows, offer);
  }

  for (const count of counts) {
    addCount(rows, count, lastOffered);
  }

  return [...rows.values()].map((row) => ({ ...row, holders: row.holders.sort(), annotations: TOOL_EFFECTS[row.name] ?? row.annotations })).sort(bySourceThenName);
}

export function isOfferedToChats(row: ToolCatalogRow): boolean {
  return row.holders.includes(CHAT_HOLDER);
}

// Oldest first, so the newest offer's source, summary, parameters and annotations are the ones left on each row.
function byOfferedAt(offers: ToolOffer[]): ToolOffer[] {
  return [...offers].sort((left, right) => left.offeredAt.localeCompare(right.offeredAt));
}

function addOffer(rows: Map<string, ToolCatalogRow>, offer: ToolOffer): void {
  for (const tool of offer.tools) {
    const row = rows.get(tool.name) ?? { ...tool, ...NO_CALLS, holders: [], parameters: null, annotations: null };

    rows.set(tool.name, { ...row, ...tool, parameters: tool.parameters ?? row.parameters, annotations: tool.annotations ?? row.annotations, holders: [...new Set([...row.holders, offer.holder])] });
  }
}

function addCount(rows: Map<string, ToolCatalogRow>, count: ToolCallCount, lastOffered: ReadonlyMap<string, OfferedTool>): void {
  const { tool, ...outcomes } = count;
  const row = rows.get(tool) ?? calledOnlyRow(tool, lastOffered.get(tool));

  rows.set(tool, { ...row, ...outcomes });
}

// No latest run or session has it: it is as it was last offered, if ever, and still listed as seen in calls only.
function calledOnlyRow(name: string, last: OfferedTool | undefined): ToolCatalogRow {
  return { name, summary: last?.summary ?? "", source: SEEN_IN_CALLS_ONLY, ...NO_CALLS, holders: [], parameters: last?.parameters ?? null, annotations: last?.annotations ?? null };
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
