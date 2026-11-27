import type { ToolDefinition } from "@agenttools/runtime";
import { readTestCasesAction, type OutsideAccessContext } from "@powerloom/core";
import { actionToolName, createActionTool } from "../actionTool";
import { grantedActionContext } from "../grantedActionContext";
import type { AdoAccess } from "../models/AdoAccess";
import type { AgentDeps } from "../models/AgentDeps";
import { logsItsOwnCalls } from "../outsideAccess";
import { testCaseGrantOf } from "./testCaseGrantOf";

// read_test_cases, for runs and chats alike: a chat names the PBI on each call, a run's is fixed to its task's, and a
// run without a PBI gets no tool.
export function testCaseTools(deps: AgentDeps, context: OutsideAccessContext, access: AdoAccess): ToolDefinition<any>[] {
  if (isRunWithoutPbi(context)) {
    return [];
  }

  const name = actionToolName(readTestCasesAction.name);
  const actionContext = grantedActionContext(deps, context.vault, { testCases: testCaseGrantOf(deps, context, access) });
  const ownPbi = context.pbiId === null ? {} : { pbiId: context.pbiId };

  logsItsOwnCalls(name);

  return [createActionTool(name, readTestCasesAction, actionContext, ownPbi)];
}

function isRunWithoutPbi({ runId, pbiId }: OutsideAccessContext): boolean {
  return runId !== null && pbiId === null;
}
