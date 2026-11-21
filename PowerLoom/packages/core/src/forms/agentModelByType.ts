import type { TypeTaker } from "../models/TypeTaker";

/** The model id of the agent that takes each task type, for the New task forms' first option. A task for no flow goes to whichever
 *  enabled agent taking its type is dispatched first, so a type is named only when exactly one enabled agent takes it (and has a
 *  stored model). With `flowAgentId` (a flow's first agent) only that agent's types are named, since the flow sends the task to it. */
export function agentModelByType(agents: readonly TypeTaker[], modelOf: Record<string, string>, flowAgentId?: string): Record<string, string> {
  const takers = agents.filter((agent) => (flowAgentId === undefined ? agent.enabled : agent.id === flowAgentId));
  const types = new Set(takers.flatMap((agent) => agent.handles));

  return Object.fromEntries([...types].flatMap((type) => namedType(type, takers, modelOf)));
}

function namedType(type: string, takers: readonly TypeTaker[], modelOf: Record<string, string>): [string, string][] {
  const ofType = takers.filter((agent) => agent.handles.includes(type));
  const model = ofType.length === 1 ? modelOf[ofType[0].id] : undefined;

  return model === undefined ? [] : [[type, model]];
}
