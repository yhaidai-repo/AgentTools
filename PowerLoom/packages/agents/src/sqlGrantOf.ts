import type { AgentDefinition } from "@agenttools/config";
import type { GrantedSqlRead, OutsideAccessContext, SqlConnectionSettings, SqlGrant, SqlGrantedConnection } from "@powerloom/core";
import { sqlRowsText, type SqlAnswer } from "@powerloom/sql";
import type { AgentDeps } from "./models/AgentDeps";
import type { OutsideToolResult } from "./models/OutsideToolResult";
import type { SqlAccess } from "./models/SqlAccess";
import { callOutside, outcomeOfCall } from "./outsideAccess";
import { connectionString, failureResult, isGranted, LOCAL_SQL_INTEGRATION, READ_SQL_INTEGRATION, resourceOf } from "./sqlTools";

// The connections an agent with Read SQL may read while its vault's Read SQL is on. An agent with Local SQL reads its
// local connections with the same tools (user decision 2026-11-06), so it can inspect what it changed. SqlReader refuses
// anything but one SELECT; every call goes to the data access log, and a denied one asks a person for the access. Null
// when the grant reaches no connection.
export function sqlGrantOf(deps: AgentDeps, agent: AgentDefinition, context: OutsideAccessContext): SqlGrant | null {
  const access = readableAccessOf(deps, agent);

  if (!access) {
    return null;
  }

  return {
    connections: access.connections.map((connection) => grantedConnection(deps, connection)),
    read: async (read) => outcomeOfCall(await callOutside(deps.outside, context, { tool: read.tool, resource: resourceOf(access, read.connection, read.database), request: read.request, run: () => answerOf(access, read) })),
  };
}

// The agent's Read SQL connections, and its Local SQL ones when that grant is on. A name is used once.
function readableAccessOf(deps: AgentDeps, agent: AgentDefinition): SqlAccess | null {
  const read = isGranted(agent, READ_SQL_INTEGRATION) && deps.sql ? deps.sql : null;
  const local = isGranted(agent, LOCAL_SQL_INTEGRATION) && deps.localSql ? deps.localSql : null;
  const connections = [...(read?.connections ?? []), ...(local?.connections ?? [])].filter((entry, index, all) => all.findIndex((other) => other.name === entry.name) === index);
  const reader = read?.reader ?? local?.reader;

  return reader && connections.length > 0 ? { reader, connections } : null;
}

function grantedConnection(deps: AgentDeps, { name, server, database }: SqlConnectionSettings): SqlGrantedConnection {
  const isLocal = deps.localSql?.connections.some((entry) => entry.name === name) ?? false;

  return { name, server, database, isLocal };
}

async function answerOf(access: SqlAccess, read: GrantedSqlRead): Promise<OutsideToolResult> {
  return resultOf(await read.read(access.reader, connectionString(access, read.connection)));
}

function resultOf(answer: SqlAnswer): OutsideToolResult {
  return answer.ok ? sqlRowsText(answer.rows) : failureResult(answer);
}
