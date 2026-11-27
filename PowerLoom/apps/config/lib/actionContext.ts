import { createPowerLoomPort } from "@powerloom/client";
import { runAction, type Action, type ActionContext, type Outcome } from "@powerloom/core";
import { getAgentConfig } from "./agentConfig";
import { getDb } from "./db";
import { powerloom } from "./powerloom";

// Every settings change that is a command (repositories, cleanup, sandbox, browser, sensitive data, vaults, the shared
// agent settings) runs as one, like the web's runWebAction: the same contract behind the web, the MCP server and this
// app. The commands used here need no skills, backlog mount or usage store.
export function runConfigAction<I, O>(command: Action<I, O>, input: unknown): Promise<Outcome<O>> {
  return runAction(command, configActionContext(), input);
}

const powerloomPort = createPowerLoomPort(powerloom);

export function configActionContext(): ActionContext {
  return {
    db: getDb(),
    actor: "human",
    powerloom: powerloomPort,
    skills: { names: async () => [] },
    backlogMount: process.env.BACKLOG_MOUNT ?? "",
    agents: getAgentConfig(),
  };
}
