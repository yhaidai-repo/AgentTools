import { backlogMountOf, type ActionContext } from "@powerloom/core";
import { agentActionContext } from "../actionTool";
import type { AgentDeps } from "../models/AgentDeps";
import { devHubActionSecrets } from "./devHubActionSecrets";

/** What a user action's call in an agent run runs as: the run's reading context in the task's vault, with the run it is in and the vault's secrets. */
export function runUserActionContext(deps: AgentDeps, vault: string, runId: number): ActionContext {
  return {
    ...agentActionContext(deps.db, backlogMountOf(deps.vaultRoot), vault),
    runId: String(runId),
    ...(deps.devHub ? { secrets: devHubActionSecrets(deps.devHub) } : {}),
  };
}
