import { createPowerLoomClient, createPowerLoomPort } from "@powerloom/client";
import { backlogMountOf, type ActionAgentRun, type ActionContext } from "@powerloom/core";
import { agentActionContext } from "./actionTool";
import type { AgentDeps } from "./models/AgentDeps";
import { runActorOf } from "./userActions/runActorOf";

/** What a run's built-in action calls run as: its agent, in `vault`, writing through PowerLoom's API, with the run. */
export function runActionContext(deps: AgentDeps, run: ActionAgentRun, vault: string): ActionContext {
  return {
    ...agentActionContext(deps.db, backlogMountOf(deps.vaultRoot), vault),
    actor: runActorOf(run.agent.id),
    powerloom: createPowerLoomPort(createPowerLoomClient(deps.powerloomUrl)),
    run,
  };
}
