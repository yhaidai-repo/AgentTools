import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import { sqlExecutionText, type SqlExecuteAnswer } from "@powerloom/sql";
import { z } from "zod";
import type { AgentDeps } from "./models/AgentDeps";
import type { LocalSqlAccess } from "./models/LocalSqlAccess";
import type { OutsideAccessContext } from "./models/OutsideAccessContext";
import type { OutsideToolResult } from "./models/OutsideToolResult";
import { defineOutsideTool } from "./outsideAccess";
import { connectionString, databaseInput, failureResult, isGranted, LOCAL_SQL_INTEGRATION, resourceOf } from "./sqlTools";

// The Local SQL write tool (user decision 2026-11-06), for an agent with the integration switched on in its Config while
// its vault's Local SQL is on with at least one enabled connection. It changes only a SQL Server on this PC: SqlWriter
// checks the connection's host on every call, so a connection edited to a remote server is refused, not trusted from the
// day it was saved. Every call goes to the data access log, a dry run too.
export function createLocalSqlTools(deps: AgentDeps, agent: AgentDefinition, context: OutsideAccessContext): ToolDefinition<any>[] {
  const access = deps.localSql;

  if (!isGranted(agent, LOCAL_SQL_INTEGRATION) || !access || access.connections.length === 0) {
    return [];
  }

  const names = access.connections.map((connection) => connection.name) as [string, ...string[]];
  const connection = z.enum(names).describe(`The local server to change: ${access.connections.map((entry) => `${entry.name} (server ${entry.server}, its own database ${entry.database || "the login's default"})`).join("; ")}`);

  return [executeTool(deps, context, access, connection)];
}

function executeTool(deps: AgentDeps, context: OutsideAccessContext, access: LocalSqlAccess, connection: z.ZodEnum<Record<string, string>>) {
  return defineOutsideTool(deps.outside, context, {
    name: "sql_execute",
    description: "Change a LOCAL SQL Server database (Local SQL: only a server on this PC): run a T-SQL script, in one transaction that commits at the end or is rolled back whole when any statement fails. Several statements, batches separated by a GO line, EXEC and DDL are fine; don't write BEGIN TRAN, COMMIT or ROLLBACK. Set dryRun to run the script and roll it back, to see the rows affected first. No row limit on writes; a result set shows at most 200 rows. A server that isn't on this PC is refused. In a chat, say what the script will change and get the user's go-ahead first (a dry run shows it).",
    input: {
      connection,
      database: databaseInput,
      sql: z.string().min(1).describe("The script, e.g. UPDATE dbo.Account SET Active = 0 WHERE LastSeen < '2025-01-01'; SELECT @@ROWCOUNT AS Deactivated"),
      dryRun: z.boolean().optional().describe("true = run everything, report it, then roll it back: nothing changes. Default false = commit."),
    },
    annotations: { destructive: true },
    resource: (input) => resourceOf(access, input.connection, input.database),
    request: (input) => `${input.dryRun ? "[dry run] " : ""}${input.sql}`,
    handler: async (input) => executeResult(await access.writer.execute(connectionString(access, input.connection), input.sql, { database: input.database, dryRun: input.dryRun })),
  });
}

function executeResult(answer: SqlExecuteAnswer): OutsideToolResult {
  return answer.ok ? sqlExecutionText(answer.execution) : failureResult(answer);
}
