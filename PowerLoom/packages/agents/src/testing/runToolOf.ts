import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import type { Action } from "@powerloom/core";
import { actionAgentRunOf } from "../actionAgentRunOf";
import { actionToolOf } from "../actionTool";
import type { AgentRunSession } from "../AgentRunSession";
import { ReadLog } from "../evidence/ReadLog";
import type { ItemRow } from "../models/ItemRow";
import type { TaskContext } from "../models/TaskContext";
import { runActionContext } from "../runActionContext";
import { depsOf } from "../toolset/catalog/standIns";
import { agentOf } from "../userActions/testing/grantedUserAction";
import type { RunToolSetup } from "./models/RunToolSetup";

export const RUN_TASK = { id: "TT-7-001", kind: "test", vault: "work", pbiId: 7, data: {} } as unknown as ItemRow;

/** A built-in action's tool as a run's toolset makes it: the run part built from the run, in the task's vault. */
export function runToolOf<I>(action: Action<I, unknown>, setup: RunToolSetup = {}): ToolDefinition<any> {
  const { deps = depsOf(), agent = agentOf("autotest"), task = RUN_TASK, runId = 5, log = new ReadLog("first message") } = setup;
  const session = { runId, commitRootRunId: runId } as AgentRunSession;
  const run = actionAgentRunOf({ deps, agent: agent as AgentDefinition } as TaskContext, session, task, log, { repos: [] });

  return actionToolOf(action, runActionContext(deps, run, task.vault));
}
