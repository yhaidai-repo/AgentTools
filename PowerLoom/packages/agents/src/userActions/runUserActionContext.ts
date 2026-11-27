import type { ActionAgentRun, ActionContext, PersonApprover } from "@powerloom/core";
import type { AgentDeps } from "../models/AgentDeps";
import { runActionContext } from "../runActionContext";
import { devHubActionSecrets } from "./devHubActionSecrets";

/**
 * What a granted user action's call in an agent run runs as, and the built-ins it invokes with it: the run's action calls
 * in the task's vault, with the task its records name, the vault's secrets and how the run asks its person.
 */
export function runUserActionContext(deps: AgentDeps, run: ActionAgentRun, approver: PersonApprover): ActionContext {
  const { task } = run;

  return {
    ...runActionContext(deps, run, task.vault),
    recordContext: { taskId: task.id, ...(task.pbiId === null ? {} : { pbiId: task.pbiId }) },
    approver,
    ...(deps.devHub ? { secrets: devHubActionSecrets(deps.devHub) } : {}),
  };
}
