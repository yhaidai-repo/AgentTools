import { backlogMountOf, readPbiAction, readRefAction, type ActionAgentRun, type ActionContext } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import type { ToolDefinition } from "@agenttools/runtime";
import { basename } from "node:path";
import { agentActionContext, createActionTool } from "../actionTool";

// read_ref: the ref.read command as an agent tool; `vaultRoot` is the run's vault's backlog root (deps.vaultRoot), named for the vault,
// whose facts the tool reads. `run` is the run part its toolset gives the call.
export function createReadRefTool(db: PowerLoomDb, vaultRoot: string, run?: ActionAgentRun): ToolDefinition<any> {
  return createActionTool("read_ref", readRefAction, readingContext(db, vaultRoot, run));
}

// read_pbi: the deprecated alias of read_ref that stored prompts, frameworks and skills still name; it answers the same, so it
// reads the facts of the run's vault only too.
export function createReadPbiTool(db: PowerLoomDb, vaultRoot: string, run?: ActionAgentRun): ToolDefinition<any> {
  return createActionTool("read_pbi", readPbiAction, readingContext(db, vaultRoot, run));
}

export function createReadRefTools(db: PowerLoomDb, vaultRoot: string, run?: ActionAgentRun): ToolDefinition<any>[] {
  return [createReadRefTool(db, vaultRoot, run), createReadPbiTool(db, vaultRoot, run)];
}

function readingContext(db: PowerLoomDb, vaultRoot: string, run?: ActionAgentRun): ActionContext {
  const context = agentActionContext(db, backlogMountOf(vaultRoot), basename(vaultRoot));

  return run ? { ...context, run } : context;
}
