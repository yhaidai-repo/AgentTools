import { backlogMountOf, readPbiAction, readRefAction } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import type { ToolDefinition } from "@agenttools/runtime";
import { basename } from "node:path";
import { agentActionContext, createActionTool } from "../actionTool";

// read_ref: the ref.read command as an agent tool; `vaultRoot` is the run's vault's backlog root (deps.vaultRoot), named for the vault,
// whose facts the tool reads.
export function createReadRefTool(db: PowerLoomDb, vaultRoot: string): ToolDefinition<any> {
  return createActionTool("read_ref", readRefAction, agentActionContext(db, backlogMountOf(vaultRoot), basename(vaultRoot)));
}

// read_pbi: the deprecated alias of read_ref that stored prompts, frameworks and skills still name; it answers the same, so it
// reads the facts of the run's vault only too.
export function createReadPbiTool(db: PowerLoomDb, vaultRoot: string): ToolDefinition<any> {
  return createActionTool("read_pbi", readPbiAction, agentActionContext(db, backlogMountOf(vaultRoot), basename(vaultRoot)));
}

export function createReadRefTools(db: PowerLoomDb, vaultRoot: string): ToolDefinition<any>[] {
  return [createReadRefTool(db, vaultRoot), createReadPbiTool(db, vaultRoot)];
}
