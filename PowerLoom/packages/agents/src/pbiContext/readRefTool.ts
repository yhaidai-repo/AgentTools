import { backlogMountOf, readRefCommand } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import type { ToolDefinition } from "@agenttools/runtime";
import { agentCommandContext, createCommandTool } from "../commandTool";

// read_ref: the ref.read command as an agent tool; `vaultRoot` is the run's vault's backlog root (deps.vaultRoot).
export function createReadRefTool(db: PowerLoomDb, vaultRoot: string): ToolDefinition<any> {
  return createCommandTool("read_ref", readRefCommand, agentCommandContext(db, backlogMountOf(vaultRoot)));
}
