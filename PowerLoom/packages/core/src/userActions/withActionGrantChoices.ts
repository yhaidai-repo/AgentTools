import type { AgentCapabilities } from "@agenttools/config";
import type { ActionGrantChoice } from "../models/ActionGrantChoice";

/** The capabilities after the form's choices on user actions; the grants the form didn't show stay as they are. */
export function withActionGrantChoices(capabilities: AgentCapabilities, choices: ActionGrantChoice[]): AgentCapabilities {
  return choices.reduce(withChoice, capabilities);
}

// A switch left off takes the grant away, a suspended one too: it would come back by itself once the action declared
// the granted thing again.
function withChoice(capabilities: AgentCapabilities, { key, declaration, on }: ActionGrantChoice): AgentCapabilities {
  if (on) {
    return granted(capabilities, key, declaration);
  }

  return capabilities.actionGrants?.[key] === undefined ? capabilities : revoked(capabilities, key);
}

function granted(capabilities: AgentCapabilities, key: string, declaration: string): AgentCapabilities {
  return {
    ...capabilities,
    integrations: { ...capabilities.integrations, [key]: true },
    actionGrants: { ...capabilities.actionGrants, [key]: declaration },
  };
}

function revoked(capabilities: AgentCapabilities, key: string): AgentCapabilities {
  return {
    ...capabilities,
    integrations: without(capabilities.integrations, key),
    actionGrants: without(capabilities.actionGrants!, key),
  };
}

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));
}
