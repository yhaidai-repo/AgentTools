import type { AgentConfigStore, AgentDefinition } from "@agenttools/config";
import { readLocalBranchesGranted } from "../betterReview/readLocalBranchesGrant";
import { readPcCheckoutsGranted } from "../pcCheckouts/readPcCheckoutsGrant";
import { REVIEW_TASK_TYPE } from "./reviewStep";

/** Whether an enabled agent takes review tasks and may read a branch that has no pull request. */
export async function hasBranchReviewer(config: Pick<AgentConfigStore, "list">): Promise<boolean> {
  const agents = await config.list();

  return agents.some(reviewsBranches);
}

function reviewsBranches(agent: AgentDefinition): boolean {
  const mayReadBranch = readLocalBranchesGranted(agent) || readPcCheckoutsGranted(agent);

  return agent.enabled && agent.handles.includes(REVIEW_TASK_TYPE) && mayReadBranch;
}
