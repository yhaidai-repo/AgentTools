import { createPowerLoomPort } from "@powerloom/client";
import { runCommand, type Command, type CommandContext, type Outcome } from "@powerloom/core";
import { getAgentConfig } from "./agentConfig";
import { getDb } from "./db";
import { powerloom } from "./powerloom";

// Every settings change that is a command (repositories, cleanup, sandbox, browser, sensitive data, vaults, the shared
// agent settings) runs as one, like the web's runWebCommand: the same contract behind the web, the MCP server and this
// app. The commands used here need no skills, backlog mount or usage store.
export function runConfigCommand<I, O>(command: Command<I, O>, input: unknown): Promise<Outcome<O>> {
  return runCommand(command, configCommandContext(), input);
}

const powerloomPort = createPowerLoomPort(powerloom);

export function configCommandContext(): CommandContext {
  return {
    db: getDb(),
    actor: "human",
    powerloom: powerloomPort,
    skills: { names: async () => [] },
    backlogMount: process.env.BACKLOG_MOUNT ?? "",
    agents: getAgentConfig(),
  };
}
