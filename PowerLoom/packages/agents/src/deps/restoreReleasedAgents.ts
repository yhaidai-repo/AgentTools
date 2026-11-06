import type { AgentDefinition, PostgresAgentConfigStore } from "@agenttools/config";

// Planning and implementation were piloted before their release; a database that ran the pilot switched them off with
// no task types (disableRetiredAgents). Only that exact state is restored, so an agent the user switches off later keeps
// its task types and stays off. It runs before the shipped defaults are merged: the merge refreshes a task type the code
// changed and would hide the pilot's state.
export const RELEASED_AGENT_IDS = ["planning", "implementation"];

const ATTEMPTS = 4;

export async function restoreReleasedAgents(store: Pick<PostgresAgentConfigStore, "get" | "saveIfUnchanged">, defaults: AgentDefinition[]): Promise<void> {
  for (const id of RELEASED_AGENT_IDS) {
    await restoreReleased(store, defaults.find((agent) => agent.id === id));
  }
}

async function restoreReleased(store: Pick<PostgresAgentConfigStore, "get" | "saveIfUnchanged">, shipped: AgentDefinition | undefined): Promise<void> {
  if (!shipped) {
    return;
  }

  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const stored = await store.get(shipped.id);

    if (!stored || !isSwitchedOffByPilot(stored)) {
      return;
    }

    if (await store.saveIfUnchanged(stored, { ...stored, enabled: shipped.enabled, handles: shipped.handles })) {
      return;
    }
  }

  console.warn(`The release of the ${shipped.id} agent was deferred after concurrent configuration edits; it stays off until the next start.`);
}

function isSwitchedOffByPilot(agent: AgentDefinition): boolean {
  return !agent.enabled && agent.handles.length === 0;
}
