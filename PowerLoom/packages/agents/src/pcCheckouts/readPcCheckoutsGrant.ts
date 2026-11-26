import type { AgentDefinition } from "@agenttools/config";

/** The grant (an integration key of the agent's Config) that lets Better Review and Autotest read branches and uncommitted edits in checkouts on this PC, read-only:
 *  PowerLoom's own worktrees and a person's checkout the task names. Off until the Config ticks it. */
export const READ_PC_CHECKOUTS_INTEGRATION = "readPcCheckouts";

export function readPcCheckoutsGranted(agent: AgentDefinition): boolean {
  return agent.capabilities.integrations?.[READ_PC_CHECKOUTS_INTEGRATION] === true;
}
