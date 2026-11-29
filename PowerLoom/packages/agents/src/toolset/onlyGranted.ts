import type { AgentDefinition } from "@agenttools/config";
import { EVERY_AGENT, ONLY_GRANTED_INTEGRATION } from "@powerloom/core";
import type { ToolGroup } from "./models/ToolGroup";

// The Config switch "Only granted tools" (quarantine): the run gets the tools its other grants give and write_result, and none of the groups every agent has
// (docs, references, hand-off, facts, captures, failure reports, web documents). A hostile file can then not steer a run into those trusted, persistent channels.
export { ONLY_GRANTED_INTEGRATION };

export function isOnlyGranted(agent: AgentDefinition): boolean {
  return agent.capabilities.integrations?.[ONLY_GRANTED_INTEGRATION] === true;
}

/** The groups as the run may have them: with the switch on, a group every agent has keeps only `keep` (the result tool). */
export function withOnlyGranted(agent: AgentDefinition, groups: ToolGroup[], keep: string): ToolGroup[] {
  if (!isOnlyGranted(agent)) {
    return groups;
  }

  return groups.map((group) => (group.source === EVERY_AGENT ? { ...group, tools: group.tools.filter((tool) => tool.name === keep) } : group));
}
