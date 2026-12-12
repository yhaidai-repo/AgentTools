import { PostgresAgentConfigStore } from "@agenttools/config";
import { createPowerLoomPort } from "@powerloom/client";
import { runAction, type Action, type ActionContext, type Outcome } from "@powerloom/core";
import { getDb, getPool } from "./db";
import { powerloom } from "./powerloom";
import { getUsageStore } from "./usage";

// Every Flow action runs its change as an action (flow.save, flow.delete, flow.run, flow.cancel, the PBI page's
// changes), like the web's runWebAction: the same contract behind the web, the MCP server and this app. The skills
// are not offered by name here: the PBI page's skill picker reads the folders itself (lib/skills.ts).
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
    agents: new PostgresAgentConfigStore(getPool()),
    usage: getUsageStore(),
  };
}
