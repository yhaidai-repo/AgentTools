import type { AgentDefinition } from "@agenttools/config";
import type { SkillAgents } from "./models/SkillAgents";
import type { SkillUsage } from "./models/SkillUsage";

// Who uses a skill: the agents that list it, and those that loaded it without listing it. A removed, disabled or unknown
// agent is named in neither, however old its log rows are.
export function skillAgentsOf(skill: string, agents: AgentDefinition[], usage: SkillUsage | undefined): SkillAgents {
  const active = agents.filter((agent) => agent.enabled);
  const holders = active.filter((agent) => agent.skills.includes(skill)).map((agent) => agent.id);
  const loaded = usage?.loaders ?? [];
  const loaders = active.filter((agent) => loaded.includes(agent.id) && !holders.includes(agent.id)).map((agent) => agent.id);

  return { holders, loaders };
}
