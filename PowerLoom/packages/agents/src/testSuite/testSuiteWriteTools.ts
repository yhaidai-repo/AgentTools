import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import { addTestCaseAction, retireTestCaseAction, updateTestCaseAction, type Action, type ActionContext } from "@powerloom/core";
import { actionToolOf } from "../actionTool";
import { WRITE_TEST_SUITE_INTEGRATION } from "./writeTestSuiteIntegration";

const WRITERS: Action<any, unknown>[] = [addTestCaseAction, updateTestCaseAction, retireTestCaseAction];

/** The chats' test case writers as a run's tools, in their run form, for an agent its Config grants "Write test cases". An agent session's
 *  answer is read-only work, so it gets none. */
export function testSuiteWriteTools(agent: AgentDefinition, context: ActionContext, isAgentSession: boolean): ToolDefinition<any>[] {
  const isGranted = agent.capabilities.integrations?.[WRITE_TEST_SUITE_INTEGRATION] === true;

  return isGranted && !isAgentSession ? WRITERS.map((action) => actionToolOf(action, context)) : [];
}
