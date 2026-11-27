import { createPowerLoomClient, createPowerLoomPort } from "@powerloom/client";
import { backlogMountOf, type ActionContext, type PersonApprover } from "@powerloom/core";
import { agentActionContext } from "../actionTool";
import type { ItemRow } from "../models/ItemRow";
import type { TaskContext } from "../models/TaskContext";
import { devHubActionSecrets } from "./devHubActionSecrets";
import { runActorOf } from "./runActorOf";

/**
 * What a granted user action's call in an agent run runs as, and the built-ins it invokes with it: the agent, in the task's
 * vault, writing through PowerLoom's API, with the run, the task its records name, the vault's secrets and how the run asks
 * its person.
 */
export function runUserActionContext({ deps, agent }: TaskContext, task: ItemRow, runId: number, approver: PersonApprover): ActionContext {
  return {
    ...agentActionContext(deps.db, backlogMountOf(deps.vaultRoot), task.vault),
    actor: runActorOf(agent.id),
    powerloom: createPowerLoomPort(createPowerLoomClient(deps.powerloomUrl)),
    runId: String(runId),
    recordContext: { taskId: task.id, ...(task.pbiId === null ? {} : { pbiId: task.pbiId }) },
    approver,
    ...(deps.devHub ? { secrets: devHubActionSecrets(deps.devHub) } : {}),
  };
}
