import type { AgentDefinition } from "@agenttools/config";

/** The grant (an integration key of the agent's Config) that lets a review with no pull request review its PBI's work branch in the runner's clone. Off until the Config ticks it. */
export const READ_LOCAL_BRANCHES_INTEGRATION = "readLocalBranches";

export function readLocalBranchesGranted(agent: AgentDefinition): boolean {
  return agent.capabilities.integrations?.[READ_LOCAL_BRANCHES_INTEGRATION] === true;
}
