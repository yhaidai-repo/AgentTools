import { actionGrantKey, type AgentCapabilities } from "@agenttools/config";
import type { ActionGrantChoice } from "../models/ActionGrantChoice";
import type { VaultActionListing } from "../models/VaultActionListing";

/** Why a choice can't be saved: only a loaded user action can be granted; a grant already held may stay or go. */
export function newGrantProblems(choices: ActionGrantChoice[], listings: VaultActionListing[], capabilities: AgentCapabilities): string[] {
  const loaded = new Set(listings.flatMap(({ vault, actions }) => actions.map(({ name }) => actionGrantKey(vault, name))));
  const isNew = ({ key, declaration, on }: ActionGrantChoice) => on && capabilities.actionGrants?.[key] !== declaration;

  return choices
    .filter((choice) => isNew(choice) && !loaded.has(choice.key))
    .map(({ key }) => `${key} can't be granted: it isn't a loaded action.`);
}
