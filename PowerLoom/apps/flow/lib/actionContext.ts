import { createPowerLoomPort } from "@powerloom/client";
import { runAction, type Action, type ActionContext, type Outcome } from "@powerloom/core";
import { getDb } from "./db";
import { powerloom } from "./powerloom";

// Every Flow action runs its change as an action (flow.save, flow.delete, flow.run, flow.cancel), like the web's
// runWebAction: the same contract behind the web, the MCP server and this app. Flow has no skills, backlog mount or
// agent store of its own: the flow actions need none of them.
export function runFlowAction<I, O>(action: Action<I, O>, input: unknown): Promise<Outcome<O>> {
  return runAction(action, flowActionContext(), input);
}

const powerloomPort = createPowerLoomPort(powerloom);

export function flowActionContext(): ActionContext {
  return {
    db: getDb(),
    actor: "human",
    powerloom: powerloomPort,
    skills: { names: async () => [] },
    backlogMount: process.env.BACKLOG_MOUNT ?? "",
  };
}
