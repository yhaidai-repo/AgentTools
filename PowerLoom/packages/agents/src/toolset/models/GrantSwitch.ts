import type { AgentDefinition } from "@agenttools/config";
import type { SkillInfo } from "@agenttools/runtime";

/** One grant an agent can have, and the agent (and the skills it loads) that has only that one. */
export interface GrantSwitch {
  grant: string;
  agent: AgentDefinition;
  skills: SkillInfo[];
}
