// Built-in agents a newer one replaced: design, replaced by planning (user decision 2026-10-28). Their stored definitions
// stay for the runs that name them, but switched off; the lists a person picks an agent from leave them out.
export const RETIRED_AGENT_IDS: readonly string[] = ["design"];

export function withoutRetiredAgents<T extends { id: string }>(agents: readonly T[]): T[] {
  return agents.filter((agent) => !RETIRED_AGENT_IDS.includes(agent.id));
}
