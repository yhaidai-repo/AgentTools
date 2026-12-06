import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import { ownedRecordsDb } from "@powerloom/core/src/testing/ownedRecordsDb";
import type { AgentDefinition } from "@agenttools/config";
import { TESTED_BY_RELATION, type AdoClient } from "@powerloom/ado";
import { findAction, getSkillAction, listSkillsAction, readAttachmentAction, readTestCasesAction, runAction, sqlDatabasesAction, sqlDescribeAction, sqlQueryAction, type ActionContext, type DataAccessEntry } from "@powerloom/core";
import type { SqlReader } from "@powerloom/sql";
import { z } from "zod";
import { ADO_INTEGRATION, createAdoTools } from "../ado/adoTools";
import { actionOfTool, actionToolOf, agentActionContext } from "../actionTool";
import { createAttachmentTool, createTaskAttachmentTool } from "../attachmentTools";
import { isOutsideTool } from "../outsideAccess";
import { createSqlTools } from "../sqlTools";
import { chatSessionTools } from "../chat/chatTools";
import { RUN_TASK, runToolOf } from "../testing/runToolOf";
import { invokeRefusal } from "../userActions/invokeLimits";
import { agentOf } from "../userActions/testing/grantedUserAction";
import { chatTools, planningRunTools, runToolsOf } from "./catalog/everyTool";
import { dbAnswering, depsOf } from "./catalog/standIns";

// A8.3: the tools runs and chats had in two variants are one action each.

const RUN_ACCESS = { vault: "demo", agentId: "research", runId: 42, owner: "powerloom-run-42", taskId: "AT-7-001", pbiId: 7 };
const CHAT_ACCESS = { vault: "demo", agentId: "chat", runId: null, owner: "powerloom-chat-s1", taskId: null, pbiId: null };

function toolIn<T extends { name: string }>(tools: T[], name: string): T {
  const tool = tools.find((entry) => entry.name === name);

  assert.ok(tool, `no tool ${name}`);

  return tool;
}

function granting(integration: string): AgentDefinition {
  return { capabilities: { integrations: { [integration]: true } } } as unknown as AgentDefinition;
}

// An outside log that keeps every entry, and access requests that are always made.
function outsideOf(entries: DataAccessEntry[]) {
  return { log: { record: async (entry: DataAccessEntry) => { entries.push(entry); } }, requests: { request: async () => ({ id: "HT-7-001", created: true }) } };
}

describe("a run's variant tools", () => {
  it("are the actions' own tools", async () => {
    const tools = await planningRunTools();
    const expected = [readAttachmentAction, readTestCasesAction, sqlQueryAction, sqlDescribeAction, sqlDatabasesAction];

    assert.deepEqual(expected.map((action) => actionOfTool(toolIn(tools, action.name.replace(".", "_")))), expected);
  });

  it("include skill_get only with a skill to load", async () => {
    const skills = [{ name: "csv-export", description: "Export CSV", body: "# CSV export" }];
    const without = await runToolsOf(agentOf("planning"), "planning");
    const tool = toolIn(await runToolsOf(agentOf("planning"), "planning", skills), "skill_get");

    assert.equal(without.some((entry) => entry.name === "skill_get"), false);
    assert.equal(actionOfTool(tool), getSkillAction);
    assert.deepEqual(Object.keys(tool.input), ["name", "file"]);
    assert.match((await tool.handler({ name: "csv-export" })).text, /^# CSV export/);
    const other = await tool.handler({ name: "www-record" });

    assert.equal(other.isError, true);
    assert.match(other.text, /^Unknown skill "www-record"\. Available: csv-export\./);
  });
});

describe("read_attachment in a run", () => {
  const empty = dbAnswering([]);

  it("reads its PBI's files only: the agent names no owner and can't choose one", async () => {
    const tool = createAttachmentTool(empty, 7);

    const result = await tool.handler({ id: "ATT-1", offset: 0, pbiId: 99, taskId: "T-9" } as never);

    assert.deepEqual(Object.keys(tool.input), ["id", "offset"]);
    assert.deepEqual(tool.annotations, { readOnly: true });
    assert.deepEqual(result, { text: "No attachment ATT-1 on PBI-7.", isError: true });
  });

  it("reads its task's files when the task has no PBI", async () => {
    const result = await createTaskAttachmentTool(empty, "GT-003").handler({ id: "ATT-1" });

    assert.deepEqual(result, { text: "No attachment ATT-1 on GT-003.", isError: true });
  });

  it("answers a page of the text", async () => {
    const result = await createAttachmentTool(dbAnswering([{ text: "hello", fileName: "a.txt", sizeBytes: 5 }]), 7).handler({ id: "ATT-1" });

    assert.deepEqual(result, { text: "hello\n\n[end, 5 chars]" });
  });

  it("takes the PBI, or the task, from a chat, and one of the two", async () => {
    const tool = toolIn(chatTools(), "read_attachment");
    const context = agentActionContext(empty, "");

    const neither = await runAction(readAttachmentAction, context, { id: "ATT-1" });
    const named = await runAction(readAttachmentAction, context, { pbiId: 8, id: "ATT-1" });

    assert.deepEqual(Object.keys(tool.input), ["pbiId", "taskId", "id", "offset"]);
    assert.match(neither.ok ? "" : neither.error, /Name the PBI \(pbiId\).*one of the two/);
    assert.deepEqual(named, { ok: false, error: "No attachment ATT-1 on PBI-8." });
  });

  it("gives a chat the files of its own vault's tasks only", async () => {
    const db = ownedRecordsDb({ "GT-003": "work" }, [{ text: "hello", fileName: "a.txt", sizeBytes: 5 }]);
    const toolOfChatOn = (vault: string) => toolIn(chatSessionTools(depsOf(), agentOf("chat"), { vault, client: "test", sessionId: "s1" }, { db } as ActionContext).tools, "read_attachment");

    const own = await toolOfChatOn("work").handler({ taskId: "GT-003", id: "ATT-1" });
    const other = await toolOfChatOn("demo").handler({ taskId: "GT-003", id: "ATT-1" });

    assert.deepEqual(own, { text: "hello\n\n[end, 5 chars]" });
    assert.deepEqual(other, { text: "No task GT-003 in vault demo.", isError: true });
  });
});

describe("read_test_cases", () => {
  const client: Partial<AdoClient> = {
    getLinkedIds: async (_id, relation) => (relation === TESTED_BY_RELATION ? [] : [1]),
  };

  function toolFor(access: typeof RUN_ACCESS | typeof CHAT_ACCESS, entries: DataAccessEntry[]) {
    const deps = depsOf({ outside: outsideOf(entries), ado: { client, orgUrl: "https://dev.azure.com/org" }, powerloomUrl: "http://powerloom:8080" });

    return toolIn(createAdoTools(deps, granting(ADO_INTEGRATION), access), "read_test_cases");
  }

  function savedCases(sent: unknown[]) {
    mock.method(globalThis, "fetch", async (request: Request) => {
      sent.push(await request.json());

      return new Response(JSON.stringify({ results: [] }), { headers: { "content-type": "application/json" } });
    });
  }

  it("reads the run's own PBI, saves the cases to it and logs the read as the run's", async (test) => {
    const entries: DataAccessEntry[] = [];
    const sent: unknown[] = [];

    test.after(() => mock.restoreAll());
    savedCases(sent);

    const tool = toolFor(RUN_ACCESS, entries);
    const result = await tool.handler({ pbiId: 99 } as never);

    assert.deepEqual(Object.keys(tool.input), []);
    assert.match(tool.description, /Test Cases that test PBI-7 \(/);
    assert.deepEqual(tool.annotations, { readOnly: false });
    assert.deepEqual(result, { text: "PBI-7 links no Test Cases in Azure DevOps." });
    assert.equal(sent.length, 1);
    assert.deepEqual([entries[0].tool, entries[0].runId, entries[0].request, entries[0].outcome], ["read_test_cases", 42, "Tested By of PBI-7", "ok"]);
    assert.equal(isOutsideTool("read_test_cases"), true);
  });

  it("takes the PBI from a chat, and saves the cases too", async (test) => {
    const entries: DataAccessEntry[] = [];
    const sent: unknown[] = [];

    test.after(() => mock.restoreAll());
    savedCases(sent);

    const tool = toolFor(CHAT_ACCESS, entries);
    const result = await tool.handler({ pbiId: 8 });

    assert.deepEqual(Object.keys(tool.input), ["pbiId"]);
    assert.match(tool.description, /Test Cases that test a PBI \(/);
    assert.equal(result.text, "PBI-8 links no Test Cases in Azure DevOps.");
    assert.equal(sent.length, 1);
    assert.deepEqual([entries[0].runId, entries[0].request], [null, "Tested By of PBI-8"]);
  });

  it("refuses without the grant", async () => {
    const outcome = await runAction(readTestCasesAction, {} as ActionContext, { pbiId: 7 });

    assert.match(outcome.ok ? "" : outcome.error, /needs Azure DevOps switched on/);
  });
});

describe("the SQL readers", () => {
  const connection = { name: "pos", server: "sql01", database: "Pos", connectionString: "Server=sql01", enabled: true };

  it("keep a run to its granted connections", () => {
    const deps = depsOf({ sql: { reader: {}, connections: [connection] }, localSql: null });
    const tool = toolIn(createSqlTools(deps, granting("readSql"), RUN_ACCESS), "sql_query");
    const names = tool.input.connection as z.ZodEnum<Record<string, string>>;

    assert.deepEqual(names.options, ["pos"]);
    assert.match(names.description!, /pos \(Read SQL; server sql01, its own database Pos;/);
    assert.deepEqual(Object.keys(tool.input), ["connection", "database", "sql"]);
  });

  it("refuse an empty table name instead of listing the tables", async () => {
    const entries: DataAccessEntry[] = [];
    const deps = depsOf({ sql: { reader: {}, connections: [connection] }, localSql: null, outside: outsideOf(entries) });

    const result = await toolIn(createSqlTools(deps, granting("readSql"), RUN_ACCESS), "sql_describe").handler({ connection: "pos", table: "  " });

    assert.equal(result.isError, true);
    assert.match(result.text, /^table: /);
    assert.deepEqual(entries, []);
  });

  it("ask a person for the access a server refused, and log the call as the run's", async () => {
    const entries: DataAccessEntry[] = [];
    const reader = { query: async () => ({ ok: false, message: "Login failed for user 'reader'.", denied: true }) } as unknown as SqlReader;
    const deps = depsOf({ sql: { reader, connections: [connection] }, localSql: null, outside: outsideOf(entries) });

    const result = await toolIn(createSqlTools(deps, granting("readSql"), RUN_ACCESS), "sql_query").handler({ connection: "pos", sql: "SELECT 1" });

    assert.equal(result.isError, true);
    assert.match(result.text, /^Login failed for user 'reader'\.\n\nAccess to pos was refused\. Task HT-7-001/);
    assert.deepEqual([entries[0].tool, entries[0].runId, entries[0].outcome], ["sql_query", 42, "denied"]);
  });

  it("refuse a call that has no grant", async () => {
    const outcome = await runAction(sqlQueryAction, {} as ActionContext, { connection: "pos", sql: "SELECT 1" });

    assert.match(outcome.ok ? "" : outcome.error, /^SQL reading isn't granted here/);
  });
});

describe("skill_list in a run", () => {
  it("lists the skills it may recommend, as lines", async () => {
    const folder = { name: "csv-export", description: "Export CSV", folder: "/skills" };
    const own = { name: "powerloom-planning", description: "Plan", folder: "/skills" };
    const tool = runToolOf(listSkillsAction, { task: RUN_TASK });
    const run = { skills: { summaries: async () => [folder, own] } };

    const outcome = await runAction(listSkillsAction, { callingRun: run } as unknown as ActionContext, {});

    assert.match(tool.description, /^List the skills you may recommend/);
    assert.deepEqual(outcome, { ok: true, value: { text: "- csv-export: Export CSV" } });
  });

  it("is Refinement's, by its writer grant", async () => {
    const names = (await runToolsOf(agentOf("better-refinement"), "refinement")).map((tool) => tool.name);

    assert.equal(names.includes("skill_list"), true);
  });

  it("answers a script in a run as a chat", async () => {
    const context = { run: {}, skills: { names: async () => [], summaries: async () => [] } } as unknown as ActionContext;

    assert.deepEqual(await runAction(listSkillsAction, context, {}), { ok: true, value: [] });
    assert.equal(actionToolOf(listSkillsAction, {} as ActionContext).description, listSkillsAction.description);
  });
});

describe("a user action's script", () => {
  it("reaches neither a PBI's files nor its test cases, and no database", () => {
    for (const name of ["read_attachment", "read_test_cases", "sql.query"]) {
      assert.ok(invokeRefusal(findAction(name)!, {}), name);
    }
  });
});
