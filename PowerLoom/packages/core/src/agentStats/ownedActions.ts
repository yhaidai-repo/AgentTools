import type { AgentDefinition } from "@agenttools/config";
import type { OwnedAction } from "../models/OwnedAction";

/** Every grant the specs give an owner, once each, with the owning agent's name (its id when it isn't listed). */
export function ownedActions(agents: AgentDefinition[]): OwnedAction[] {
  const actions = new Map<string, OwnedAction>();

  for (const spec of agents.flatMap((agent) => agent.integrationSpecs ?? [])) {
    addOwned(actions, agents, spec);
  }

  return [...actions.values()];
}

/** The owned grant that gave a tool: an offer names its grant by the spec's label, or by its key when the agent didn't
 *  list it. A tool seen only in calls has no grant ("Seen in calls only"), so it stays with the name rules. */
export function actionOf(tool: { source: string }, actions: OwnedAction[]): OwnedAction | undefined {
  return actions.find((action) => action.label === tool.source || action.key === tool.source);
}

function addOwned(actions: Map<string, OwnedAction>, agents: AgentDefinition[], spec: AgentDefinition["integrationSpecs"][number]): void {
  const owner = spec.owner;

  if (owner === undefined || actions.has(spec.key)) {
    return;
  }

  actions.set(spec.key, { key: spec.key, label: spec.label, owner, ownerName: agentName(agents, owner) });
}

function agentName(agents: AgentDefinition[], id: string): string {
  return agents.find((agent) => agent.id === id)?.label ?? id;
}
