import type { AgentDefinition } from "@agenttools/config";

// The agent that takes fix tasks (the implementation agent by default): its Run now starts a fix task, and nothing else does
// (the schedule leaves fix tasks open). Null when no agent takes them.
export function fixAgentOf(agents: Pick<AgentDefinition, "id" | "enabled" | "handles">[]): Pick<AgentDefinition, "id" | "enabled"> | null {
  const takers = agents.filter((agent) => agent.handles.includes("fix"));

  return takers.find((agent) => agent.enabled) ?? takers[0] ?? null;
}
