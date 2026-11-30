import type { DataAccessCall } from "@powerloom/core";
import { ALL_ACCESS_AGENTS, type ToolCatalogRow } from "@powerloom/core";

export { agentsOf, ALL_ACCESS_AGENTS as ALL_AGENTS, dataAccessAgents as agentChoices, isOfferedToChats, loadDataAccess, loadFailureReportGroups, loadToolCallCounts, loadToolFailureCounts, loadToolConnectionCounts, ownedActions, readKnownTools, readToolOffers, readVaultActionListings, toolCatalog } from "@powerloom/core";
export type { ToolCatalogRow } from "@powerloom/core";

// The Tools tab's name for a logged call (core's DataAccessCall; DataAccessRow in core is the row as written).
export type DataAccessRow = DataAccessCall;

/** The agent the URL names, or all agents when it names none; `unknown` is the name that is no choice. */
export function agentSelection(choices: string[], requested: string | undefined): { agent: string; unknown: string | undefined } {
  const agent = choices.find((choice) => choice === requested);

  return { agent: agent ?? ALL_ACCESS_AGENTS, unknown: agent === undefined ? requested : undefined };
}

// With one agent chosen: the tools it has, and any other tool it called in the period.
export function toolsOfAgent(rows: ToolCatalogRow[], agent: string): ToolCatalogRow[] {
  return agent === ALL_ACCESS_AGENTS ? rows : rows.filter((row) => row.holders.includes(agent) || row.calls > 0);
}
