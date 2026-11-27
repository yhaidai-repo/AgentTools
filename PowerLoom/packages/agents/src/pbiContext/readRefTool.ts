import { backlogMountOf, readPbiAction, readRefAction, type ActionAgentRun, type ActionContext } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import type { ToolDefinition } from "@agenttools/runtime";
import { basename } from "node:path";
import { actionToolOf, agentActionContext } from "../actionTool";

// ref_read for a run; `vaultRoot` is the run's vault's backlog root (deps.vaultRoot), named for the vault, whose facts
// the tool reads. `run` is the run part its toolset gives the call.
export function createReadRefTool(db: PowerLoomDb, vaultRoot: string, run?: ActionAgentRun): ToolDefinition<any> {
  return actionToolOf(readRefAction, readingContext(db, vaultRoot, run));
}

// pbi_read: the deprecated alias of ref_read that stored prompts, frameworks and skills may still name; it answers the
// same, so it reads the facts of the run's vault only too.
export function createReadPbiTool(db: PowerLoomDb, vaultRoot: string, run?: ActionAgentRun): ToolDefinition<any> {
  return actionToolOf(readPbiAction, readingContext(db, vaultRoot, run));
}

export function createReadRefTools(db: PowerLoomDb, vaultRoot: string, run?: ActionAgentRun): ToolDefinition<any>[] {
  return [createReadRefTool(db, vaultRoot, run), createReadPbiTool(db, vaultRoot, run)];
}

function readingContext(db: PowerLoomDb, vaultRoot: string, run?: ActionAgentRun): ActionContext {
  const context = agentActionContext(db, backlogMountOf(vaultRoot), basename(vaultRoot));

  return run ? { ...context, run } : context;
}
