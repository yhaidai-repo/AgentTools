import { actionGrantKey, actionSwitches, type AgentDefinition } from "@agenttools/config";
import type { Outcome, UserAction, VaultUserActions } from "@powerloom/core";
import type { ChatUserActions } from "./models/ChatUserActions";
import type { VaultActionRegistry } from "./VaultActionRegistry";

// An MCP client waits for the session to open, so a chat opens with what is built by then.
const CHAT_WAIT_MILLISECONDS = 10_000;

/** The vault's user actions a chat session's tools are built from: what is loaded within a short wait, and the rest later. */
export async function userActionsOfChat(registry: VaultActionRegistry | null | undefined, agent: AgentDefinition, vault: string): Promise<ChatUserActions> {
  const opening = await userActionsToOffer(registry, agent, vault, (granted) => granted.within(vault, CHAT_WAIT_MILLISECONDS));

  return {
    loaded: opening?.actions ?? [],
    whenBuilt: opening?.stillBuilding ? userActionsOfRun(registry, agent, vault) : null,
  };
}

/** The vault's user actions a run's tools are built from, once the whole load is done. */
export async function userActionsOfRun(registry: VaultActionRegistry | null | undefined, agent: AgentDefinition, vault: string): Promise<UserAction[]> {
  const loaded = await userActionsToOffer(registry, agent, vault, (granted) => granted.of(vault));

  return loaded?.actions ?? [];
}

// A vault the agent holds a grant in is waited for, as tools are built from what is loaded. Any other load only starts:
// it keeps what the Config page lists current, and nobody waits for it. Null when there is nothing to offer.
async function userActionsToOffer(
  registry: VaultActionRegistry | null | undefined,
  agent: AgentDefinition,
  vault: string,
  load: (registry: VaultActionRegistry) => Promise<Outcome<VaultUserActions>>,
): Promise<VaultUserActions | null> {
  if (!registry) {
    return null;
  }

  if (!holdsGrantIn(agent, vault)) {
    registry.preload(vault);

    return null;
  }

  const loaded = await load(registry);

  if (!loaded.ok) {
    console.error(`${agent.id} gets no user action of vault ${vault}: ${loaded.error}`);

    return null;
  }

  return loaded.value;
}

function holdsGrantIn(agent: AgentDefinition, vault: string): boolean {
  const ofVault = actionGrantKey(vault, "");

  return Object.entries(actionSwitches(agent.capabilities)).some(([key, on]) => on && key.startsWith(ofVault));
}
