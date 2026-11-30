import type { ToolCatalogRow } from "../models/ToolCatalogRow";

/** The holder shown for a logged access PowerLoom itself makes: no agent's Config grants it. */
export const SYSTEM_HOLDER = "PowerLoom";

/** What gives a name that is logged like a tool call but is no tool a model calls. */
export const LOGGED_ACCESS_SOURCE = "PowerLoom (logged access)";

const LOGGED_ACCESS_SUMMARIES = new Map([["cleanup", "PowerLoom's own cleanup job (not an agent tool): what it removed is logged here."]]);

export function isLoggedAccess(row: Pick<ToolCatalogRow, "source">): boolean {
  return row.source === LOGGED_ACCESS_SOURCE;
}

/** The catalog fields of a logged-access name, or undefined when the name is no logged access. */
export function loggedAccessOf(name: string): Pick<ToolCatalogRow, "summary" | "source" | "holders"> | undefined {
  const summary = LOGGED_ACCESS_SUMMARIES.get(name);

  return summary === undefined ? undefined : { summary, source: LOGGED_ACCESS_SOURCE, holders: [SYSTEM_HOLDER] };
}
