import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import { sqlDatabasesAction, sqlDescribeAction, sqlQueryAction, sqlTarget, type Action, type OutsideAccessContext, type OutsideResource } from "@powerloom/core";
import type { SqlFailure } from "@powerloom/sql";
import { actionToolOf } from "./actionTool";
import { grantedActionContext } from "./grantedActionContext";
import type { AgentDeps } from "./models/AgentDeps";
import type { OutsideToolResult } from "./models/OutsideToolResult";
import type { SqlAccess } from "./models/SqlAccess";
import { logsItsOwnCalls } from "./outsideAccess";
import { sqlGrantOf } from "./sqlGrantOf";

export const READ_SQL_INTEGRATION = "readSql";
export const LOCAL_SQL_INTEGRATION = "localSql";

const READERS: Action<any, unknown>[] = [sqlDatabasesAction, sqlQueryAction, sqlDescribeAction];

// The SQL reading tools (Read SQL, user decision 2026-10-12), for runs and chats alike: the sql actions, for an agent
// granted a connection. Without a grant there is no tool.
export function createSqlTools(deps: AgentDeps, agent: AgentDefinition, context: OutsideAccessContext): ToolDefinition<any>[] {
  const grant = sqlGrantOf(deps, agent, context);

  if (!grant) {
    return [];
  }

  const actionContext = grantedActionContext(deps, context.vault, { sql: grant });
  const tools = READERS.map((action) => actionToolOf(action, actionContext));

  tools.forEach((tool) => logsItsOwnCalls(tool.name));

  return tools;
}

export function isGranted(agent: AgentDefinition, integration: string): boolean {
  return agent.capabilities.integrations?.[integration] === true;
}

/** A failed or refused SQL call as the agent and the data access log read it: `refused` = a guard said no, `denied` = the login. */
export function failureResult(answer: SqlFailure): OutsideToolResult {
  return { text: answer.message, isError: true, refusal: answer.refused ? answer.message : undefined, denied: answer.denied };
}

export function resourceOf(access: Pick<SqlAccess, "connections">, name: string, database?: string): OutsideResource {
  const connection = access.connections.find((entry) => entry.name === name)!;

  return { kind: "sql", resource: connection.name, target: sqlTarget(connection, database) };
}

export function connectionString(access: Pick<SqlAccess, "connections">, name: string): string {
  return access.connections.find((connection) => connection.name === name)!.connectionString;
}
