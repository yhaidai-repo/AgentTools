import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { SqlAnswer, SqlExecuteAnswer, SqlReader, SqlWriter } from "@powerloom/sql";
import { createLocalSqlTools } from "./localSqlTools";
import type { AgentDeps } from "./models/AgentDeps";
import type { DataAccessEntry } from "./models/DataAccessEntry";
import { sqlGroups } from "./sqlGroups";
import { createSqlTools } from "./sqlTools";

const context = { vault: "work-projects", agentId: "data-fixer", runId: 7, owner: "powerloom-run-7", taskId: "AT-1-001", pbiId: 1 };
const localOnly = { capabilities: { integrations: { localSql: true } } } as unknown as AgentDefinition;
const readOnly = { capabilities: { integrations: { readSql: true } } } as unknown as AgentDefinition;
const both = { capabilities: { integrations: { readSql: true, localSql: true } } } as unknown as AgentDefinition;
const nobody = { capabilities: { integrations: {} } } as unknown as AgentDefinition;
const remoteRead = { name: "pos", server: "sql01", database: "Pos_Development", connectionString: "Server=sql01;Database=Pos_Development", enabled: true };
const local = { name: "pos-local", server: "localhost", database: "Pos_Local", connectionString: "Server=localhost;Database=Pos_Local", enabled: true };

const committed: SqlExecuteAnswer = { ok: true, execution: { dryRun: false, batches: 1, rowsAffected: [3, 4], resultSets: [], omittedResultSets: 0, messages: [] } };
const oneRow: SqlAnswer = { ok: true, rows: { columns: ["a"], rows: [[1]], truncated: false, moreResultSets: 0 } };

interface Recorded {
  writes: unknown[][];
  reads: { method: string; args: unknown[] }[];
  entries: DataAccessEntry[];
}

// A writer that answers as told and remembers each call, a reader that remembers its calls, and deps whose log keeps every entry.
function fakeDeps(answer: SqlExecuteAnswer = committed): { deps: AgentDeps; recorded: Recorded } {
  const recorded: Recorded = { writes: [], reads: [], entries: [] };
  const writer = { execute: async (...args: unknown[]) => (recorded.writes.push(args), answer) } as unknown as SqlWriter;
  const remember = (method: string) => async (...args: unknown[]) => (recorded.reads.push({ method, args }), oneRow);
  const reader = { query: remember("query"), listTables: remember("listTables"), describeTable: remember("describeTable"), listDatabases: remember("listDatabases") } as unknown as SqlReader;
  const log = { record: async (entry: DataAccessEntry) => { recorded.entries.push(entry); } };
  const requests = { request: async () => ({ id: "HT-1-001", created: true }) };
  const deps = { outside: { log, requests }, sql: { reader, connections: [remoteRead] }, localSql: { reader, writer, connections: [local] } } as unknown as AgentDeps;

  return { deps, recorded };
}

function toolNamed(deps: AgentDeps, agent: AgentDefinition, name: string) {
  const tool = [...createLocalSqlTools(deps, agent, context), ...createSqlTools(deps, agent, context)].find((candidate) => candidate.name === name);

  assert.ok(tool, `no tool ${name}`);

  return tool;
}

describe("createLocalSqlTools", () => {
  it("gives sql_execute to an agent with the Local SQL grant", () => {
    const { deps } = fakeDeps();

    assert.deepEqual(createLocalSqlTools(deps, localOnly, context).map((tool) => tool.name), ["sql_execute"]);
  });

  it("gives nothing without the grant, even with Read SQL on", () => {
    const { deps } = fakeDeps();

    assert.deepEqual(createLocalSqlTools(deps, nobody, context), []);
    assert.deepEqual(createLocalSqlTools(deps, readOnly, context), []);
  });

  it("gives nothing while the vault has no usable Local SQL connection", () => {
    const { deps } = fakeDeps();

    assert.deepEqual(createLocalSqlTools({ ...deps, localSql: null }, localOnly, context), []);
    assert.deepEqual(createLocalSqlTools({ ...deps, localSql: { ...deps.localSql!, connections: [] } }, localOnly, context), []);
  });

  it("accepts only a Local SQL connection, never a Read SQL one", () => {
    const { deps } = fakeDeps();
    const connection = (toolNamed(deps, both, "sql_execute").input as Record<string, { safeParse: (value: unknown) => { success: boolean } }>).connection;

    assert.equal(connection.safeParse("pos-local").success, true);
    assert.equal(connection.safeParse("pos").success, false);
  });

  it("is marked destructive for the clients that gate on it", () => {
    const { deps } = fakeDeps();

    assert.equal(toolNamed(deps, localOnly, "sql_execute").annotations?.destructive, true);
  });

  it("runs the script on the connection's string, in the named database, and commits by default", async () => {
    const { deps, recorded } = fakeDeps();

    const result = await toolNamed(deps, localOnly, "sql_execute").handler({ connection: "pos-local", database: "Pos_Other", sql: "UPDATE dbo.A SET X = 1" });

    assert.deepEqual(recorded.writes, [[local.connectionString, "UPDATE dbo.A SET X = 1", { database: "Pos_Other", dryRun: undefined }]]);
    assert.match(result.text, /Committed/);
    assert.equal(result.isError, undefined);
  });

  it("passes a dry run on and tells the agent nothing changed", async () => {
    const { deps, recorded } = fakeDeps({ ok: true, execution: { ...(committed as { execution: object }).execution, dryRun: true } as never });

    const result = await toolNamed(deps, localOnly, "sql_execute").handler({ connection: "pos-local", sql: "DELETE dbo.A", dryRun: true });

    assert.deepEqual(recorded.writes[0].slice(2), [{ database: undefined, dryRun: true }]);
    assert.match(result.text, /Dry run/);
    assert.match(result.text, /nothing changed/);
  });

  it("writes every call to the data access log: tool, target, script, outcome and rows affected", async () => {
    const { deps, recorded } = fakeDeps();

    await toolNamed(deps, localOnly, "sql_execute").handler({ connection: "pos-local", sql: "UPDATE dbo.A SET X = 1" });
    await toolNamed(deps, localOnly, "sql_execute").handler({ connection: "pos-local", database: "Pos_Other", sql: "DELETE dbo.A", dryRun: true });

    assert.equal(recorded.entries.length, 2);
    assert.deepEqual(recorded.entries.map((entry) => [entry.tool, entry.kind, entry.resource, entry.target, entry.request, entry.outcome, entry.rows]), [
      ["sql_execute", "sql", "pos-local", "localhost/Pos_Local", "UPDATE dbo.A SET X = 1", "ok", 7],
      ["sql_execute", "sql", "pos-local", "localhost/Pos_Other", "[dry run] DELETE dbo.A", "ok", 7],
    ]);
    assert.equal(recorded.entries[0].agentId, "data-fixer");
    assert.equal(recorded.entries[0].runId, 7);
  });

  it("logs a refused script as refused, and tells the agent why", async () => {
    const refusal = "Refused: Local SQL changes only this PC's own SQL Server (localhost, 127.0.0.1 or ::1, or a container PowerLoom started), and \"10.0.0.5\" isn't one. Nothing was run.";
    const { deps, recorded } = fakeDeps({ ok: false, message: refusal, refused: true });

    const result = await toolNamed(deps, localOnly, "sql_execute").handler({ connection: "pos-local", sql: "DELETE dbo.A" });

    assert.equal(result.isError, true);
    assert.equal(result.text, refusal);
    assert.equal(recorded.entries[0].outcome, "refused");
    assert.equal(recorded.entries[0].reason, refusal);
  });

  it("logs a script the server rolled back as failed", async () => {
    const { deps, recorded } = fakeDeps({ ok: false, message: "Invalid object name 'dbo.Missing'.\n\nThe whole script was rolled back: nothing changed.", errorNumber: 208 });

    const result = await toolNamed(deps, localOnly, "sql_execute").handler({ connection: "pos-local", sql: "DELETE dbo.Missing" });

    assert.equal(result.isError, true);
    assert.match(result.text, /rolled back/);
    assert.equal(recorded.entries[0].outcome, "failed");
  });
});

describe("the SQL readers with Local SQL", () => {
  it("serve an agent with only the Local SQL grant, over its local connections", async () => {
    const { deps, recorded } = fakeDeps();

    const names = createSqlTools(deps, localOnly, context).map((tool) => tool.name);
    await toolNamed(deps, localOnly, "sql_query").handler({ connection: "pos-local", sql: "SELECT TOP 5 * FROM dbo.A" });

    assert.deepEqual(names, ["sql_databases", "sql_query", "sql_describe"]);
    assert.deepEqual(recorded.reads, [{ method: "query", args: [local.connectionString, "SELECT TOP 5 * FROM dbo.A", undefined] }]);
    assert.equal(recorded.entries[0].target, "localhost/Pos_Local");
  });

  it("offer both kinds of connection to an agent with both grants, and only Read SQL's with that grant alone", () => {
    const { deps } = fakeDeps();
    const choices = (agent: AgentDefinition) => (toolNamed(deps, agent, "sql_query").input as Record<string, { options: string[] }>).connection.options;

    assert.deepEqual(choices(both), ["pos", "pos-local"]);
    assert.deepEqual(choices(readOnly), ["pos"]);
    assert.deepEqual(choices(localOnly), ["pos-local"]);
  });

  it("do not offer Local SQL's connections to an agent without its grant", () => {
    const { deps } = fakeDeps();

    assert.deepEqual(createSqlTools(deps, nobody, context), []);
  });
});

describe("sqlGroups", () => {
  const withSpecs = (agent: AgentDefinition) => ({ ...agent, integrationSpecs: [{ key: "readSql", label: "Read SQL (SQL Server)", description: "" }, { key: "localSql", label: "Local SQL (change a local SQL Server)", description: "" }] }) as unknown as AgentDefinition;

  it("name Read SQL as the source of the readers and Local SQL as the source of sql_execute", () => {
    const { deps } = fakeDeps();

    const groups = sqlGroups(deps, withSpecs(both), context).map((group) => [group.source, group.tools.map((tool) => tool.name)]);

    assert.deepEqual(groups, [["Read SQL (SQL Server)", ["sql_databases", "sql_query", "sql_describe"]], ["Local SQL (change a local SQL Server)", ["sql_execute"]]]);
  });

  it("name Local SQL as the source of the readers when it is the only grant", () => {
    const { deps } = fakeDeps();

    const groups = sqlGroups(deps, withSpecs(localOnly), context);

    assert.equal(groups[0].source, "Local SQL (change a local SQL Server)");
  });
});
