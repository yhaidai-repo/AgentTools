import { actionGrantKey, type AgentDefinition } from "@agenttools/config";
import type { ListedUserAction } from "../models/ListedUserAction";
import type { OfferedTool } from "../models/OfferedTool";
import type { ToolCatalogRow } from "../models/ToolCatalogRow";
import type { ToolHints } from "../models/ToolHints";
import type { VaultActionListing } from "../models/VaultActionListing";
import { declarationOf } from "../userActions/declarationOf";
import { grantStateOf } from "../userActions/grantStateOf";
import { userActionToolName } from "../userActions/userActionToolName";
import { toolSummaryOf } from "./toolSummary";
import { CUSTOM_ACTIONS_SOURCE } from "./toolSourceNames";

/** The vault's own actions as tools, from the manifests a host loaded (not from what runs were offered): held by the
 *  agents whose Config grants the action as it declares itself now. A parameter list comes from a run that was offered it. */
export function customActionRows(listing: VaultActionListing | null, agents: AgentDefinition[], offered: ReadonlyMap<string, OfferedTool>): CustomActionRow[] {
  if (listing === null) {
    return [];
  }

  return listing.actions.map((action) => {
    const name = userActionToolName(action.name);

    return { name, summary: toolSummaryOf(action.description), source: CUSTOM_ACTIONS_SOURCE, holders: holdersOfAction(listing.vault, action, agents), parameters: offered.get(name)?.parameters ?? null, annotations: hintsOf(action) };
  });
}

type CustomActionRow = Pick<ToolCatalogRow, "name" | "summary" | "source" | "holders" | "parameters" | "annotations">;

function holdersOfAction(vault: string, action: ListedUserAction, agents: AgentDefinition[]): string[] {
  const key = actionGrantKey(vault, action.name);

  return agents.filter((agent) => grantStateOf(agent.capabilities, key, declarationOf(action)) === "granted").map((agent) => agent.id);
}

// As the action's tool is annotated: one that needs a person's yes is never read-only, a plain write says so too.
function hintsOf(action: ListedUserAction): ToolHints {
  if (action.effect === "read" && !action.needsPersonYes) {
    return { readOnly: true };
  }

  return action.effect === "destructive" ? { destructive: true } : { readOnly: false };
}
