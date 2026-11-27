import type { ToolDefinition, ToolResult } from "@agenttools/runtime";
import type { UserAction } from "@powerloom/core";
import type { DataAccessOutcome } from "@powerloom/db";
import { logsItsOwnCalls } from "../outsideAccess";
import type { ActionLogging } from "./models/ActionLogging";
import type { LoggedCall } from "./models/LoggedCall";

/**
 * A user action's tool logs its own calls, one data access log row each, so the run's and the chat's loggers leave it
 * alone. No row holds the input, the result or an error text. A call whose script got it names the declared hosts and how
 * it ended; one refused before that (no grant, no yes, nothing started) names no host.
 */
export function withActionLog(toolOf: (onScriptStarted: () => void) => ToolDefinition<any>, action: UserAction, logging: ActionLogging): ToolDefinition<any> {
  const tool = toolOf(() => {});

  // By name, so every user action tool is marked: two vaults may give one name to an action with hosts and one without.
  logsItsOwnCalls(tool.name);

  return {
    ...tool,
    handler: async (input, call) => {
      const startedAt = new Date();
      let hasStarted = false;
      let result: ToolResult | null = null;

      try {
        result = await toolOf(() => (hasStarted = true)).handler(input, call);

        return result;
      } finally {
        await record(logging, action, { tool: tool.name, startedAt, hasStarted, hasFailed: result === null || result.isError === true });
      }
    },
  };
}

function record({ log, access }: ActionLogging, action: UserAction, { tool, startedAt, hasStarted, hasFailed }: LoggedCall): Promise<void> {
  const hosts = hasStarted ? (action.declares?.hosts ?? []) : [];
  const reached = hosts.join(", ");

  return log.record({
    ...access,
    tool,
    kind: hosts.length > 0 ? "web" : "other",
    resource: reached || tool,
    target: action.name,
    request: `user action ${action.name} ${action.version}`,
    outcome: outcomeOf(hasStarted, hasFailed),
    reason: null,
    rows: null,
    bytes: null,
    truncated: false,
    startedAt,
    durationMs: Date.now() - startedAt.getTime(),
  });
}

function outcomeOf(hasStarted: boolean, hasFailed: boolean): DataAccessOutcome {
  if (!hasStarted) {
    return "refused";
  }

  return hasFailed ? "failed" : "ok";
}
