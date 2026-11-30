import type { AgentDefinition } from "@agenttools/config";
import type { CatalogTool } from "../models/CatalogTool";

// The holder of the chats' offer, the agents' CHAT_AGENT_ID: what it holds is exposed to chats over PowerLoom's MCP server.
export const CHAT_HOLDER = "chat";

// Grants that are no integration switch of an agent's Config: its other settings, or nothing an agent sets.
export const CAN_ASSIGN_GRANT = "canAssign";
export const CAN_START_AGENTS_GRANT = "canStartAgents";
export const SKILLS_GRANT = "skills";
export const WEB_ACCESS_GRANT = "webAccess";
/** The runtime's built-in tools in the run's own worktree (AgentCapabilities of the same names). */
export const READ_CODE_GRANT = "readCode";
export const EDIT_CODE_GRANT = "editCode";
export const SHELL_GRANT = "shell";
export const SUB_AGENTS_GRANT = "subAgents";
/** The plan and build writers' switches: the runs they give a GSD worktree, whose workflows (/gsd-*) the Skill tool runs. */
export const WORK_IN_GSD_GRANTS = ["writePlan", "writeImplementation"];
/** The switch "Only granted tools" (quarantine): a run gets only the tools its other grants give and write_result. */
export const ONLY_GRANTED_INTEGRATION = "onlyGranted";
/** Held by an agent without the quarantine switch: what every agent has, but a quarantined run. */
export const NOT_ONLY_GRANTED_GRANT = "notOnlyGranted";
/** The entry of an Auto flow gets its tool from the flow, so no agent's Config grants it. */
export const AUTO_FLOW_GRANT = "autoFlow";

/** A grant of switches that must all be on (the Mongo seed needs both Mongo grants): their names joined. */
export const JOINT_GRANT_SEPARATOR = "+";

const SETTING_GRANTS: Record<string, (agent: AgentDefinition) => boolean> = {
  [CAN_ASSIGN_GRANT]: (agent) => agent.canAssign.length > 0,
  [CAN_START_AGENTS_GRANT]: (agent) => (agent.canStartAgents ?? []).length > 0,
  [SKILLS_GRANT]: (agent) => agent.skills.length > 0,
  [WEB_ACCESS_GRANT]: (agent) => agent.capabilities.webAccess === true,
  [READ_CODE_GRANT]: (agent) => agent.capabilities.readCode === true,
  [EDIT_CODE_GRANT]: (agent) => agent.capabilities.editCode === true,
  [SHELL_GRANT]: (agent) => agent.capabilities.shell === true,
  [SUB_AGENTS_GRANT]: (agent) => agent.capabilities.subAgents === true,
  [NOT_ONLY_GRANTED_GRANT]: (agent) => agent.capabilities.integrations?.[ONLY_GRANTED_INTEGRATION] !== true,
  [AUTO_FLOW_GRANT]: () => false,
};

/** The agents (by id) whose Config gives the tool: the chat agent when chats are offered it, the others when runs get it. */
export function holdersOf(tool: CatalogTool, agents: AgentDefinition[]): string[] {
  return agents.filter((agent) => holds(tool, agent)).map((agent) => agent.id);
}

function holds(tool: CatalogTool, agent: AgentDefinition): boolean {
  return isGranted(agent.id === CHAT_HOLDER ? tool.chatGrants : tool.grants, agent);
}

function isGranted(grants: string[] | null, agent: AgentDefinition): boolean {
  return grants !== null && (grants.length === 0 || grants.some((grant) => isSwitchedOn(grant, agent)));
}

function isSwitchedOn(grant: string, agent: AgentDefinition): boolean {
  return grant.split(JOINT_GRANT_SEPARATOR).every((single) => isSingleSwitchedOn(single, agent));
}

function isSingleSwitchedOn(grant: string, agent: AgentDefinition): boolean {
  return SETTING_GRANTS[grant]?.(agent) ?? agent.capabilities.integrations?.[grant] === true;
}
