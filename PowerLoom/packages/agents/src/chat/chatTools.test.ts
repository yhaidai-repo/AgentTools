import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import { ACTIONS, type ActionContext } from "@powerloom/core";
import { ownedRecordsDb } from "@powerloom/core/src/testing/ownedRecordsDb";
import type { SqlReader, SqlWriter } from "@powerloom/sql";
import { ADO_INTEGRATION } from "../ado/adoTools";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { actionToolName } from "../actionTool";
import { DEVHUB_INTEGRATION } from "../devHubTools";
import { actionTools } from "../actionTool";
import type { AgentDeps } from "../models/AgentDeps";
import { isOutsideTool } from "../outsideAccess";
import { createReadRefTool } from "../pbiContext/readRefTool";
import { LOCAL_MONGO_INTEGRATION } from "../localMongo/localMongoIntegration";
import { LOCAL_SQL_INTEGRATION } from "../sqlTools";
import { ownedTaskDb, vaultOwnedTaskDb } from "../testing/ownedTaskDb";
import { classifyToolCall } from "../toolKinds";
import { ACTIONS_SOURCE } from "../toolset/toolSources";
import { chatSessionTools, chatTools } from "./chatTools";
import { CHAT_AGENT_ID } from "./models/ChatPrincipal";

// What the owner's rule asks of a changing tool (2026-10-24): it replaces a page or dialog, so it says what to ask for,
// confirm, show or offer first.
const ASK_OR_CONFIRM = /\b(ask|confirm|show|offer)\w*\b/i;
const POWERLOOM_MD = new URL("../../../../templates/vault/POWERLOOM.md", import.meta.url);

// Deps with every reader that can share an action's name switched on (Read SQL: sql_query, sql_describe, sql_databases).
function fakeDeps(): AgentDeps {
  const log = { record: async () => {} };
  const connection = { name: "pos", server: "sql01", database: "Pos", connectionString: "Server=sql01", enabled: true };
  const local = { name: "pos-local", server: "localhost", database: "Pos_Local", connectionString: "Server=localhost", enabled: true };

  return {
    db: {},
    config: { get: async () => null },
    docsRoot: "/vaults/work",
    docsExclude: [],
    docUsageLog: null,
    accessLog: log,
    outside: { log, requests: { request: async () => ({ id: "HT-1-001", created: true }) } },
    sql: { reader: {} as SqlReader, connections: [connection] },
    localSql: { reader: {} as SqlReader, writer: {} as SqlWriter, connections: [local] },
    localMongo: { reader: {}, writer: {}, seeder: {}, gate: {}, connections: [{ name: "scratch", server: "localhost:27018", database: "", connectionString: "mongodb://localhost:27018", enabled: true }] },
    confluence: { client: null, site: null, problem: "Confluence is off for work: switch it on in Configuration → Integrations." },
    azure: { settings: { enabledKinds: { mongo: true }, resources: [{ name: "dev-mongo", kind: "mongo", target: "dev.example.com:27017", secret: "mongodb://reader:pw@dev.example.com:27017/", display: "dev", enabled: true }], subscription: "" }, server: null, serviceBus: null, mongo: { reader: {}, connectionStrings: {} } },
    devHub: null,
    ado: null,
  } as unknown as AgentDeps;
}

// The chat agent with Local SQL granted, which its defaults leave off: sql_execute is a tool a person switches on.
function withLocalSql(agent: AgentDefinition): AgentDefinition {
  return { ...agent, capabilities: { ...agent.capabilities, integrations: { ...agent.capabilities.integrations, [LOCAL_SQL_INTEGRATION]: true } } };
}

// The same for Local Mongo, whose mongo_write the vault's POWERLOOM.md names.
function withLocalMongo(agent: AgentDefinition): AgentDefinition {
  return { ...agent, capabilities: { ...agent.capabilities, integrations: { ...agent.capabilities.integrations, [LOCAL_MONGO_INTEGRATION]: true } } };
}

// And Azure DevOps, whose read_test_cases a chat has only with its grant.
function withAdo(agent: AgentDefinition): AgentDefinition {
  return { ...agent, capabilities: { ...agent.capabilities, integrations: { ...agent.capabilities.integrations, [ADO_INTEGRATION]: true } } };
}

function sessionTools(actions = {} as ActionContext, config: AgentDeps["config"] = fakeDeps().config) {
  const chat = withAdo(withLocalMongo(withLocalSql(AGENT_DEFAULTS.find((agent) => agent.id === CHAT_AGENT_ID)!)));
  const deps = { ...fakeDeps(), config, ado: { client: {}, orgUrl: "https://dev.azure.com/org" } } as unknown as AgentDeps;

  return chatTools(deps, chat, { vault: "work", client: "test", sessionId: "s1" }, actions);
}

// The stored Chat agent as a person saved its Other vaults for chats setting; `setting` can be changed while a session is open.
function vaultSetting(setting: { access: Record<string, string[]> }): AgentDeps["config"] {
  const chat = AGENT_DEFAULTS.find((agent) => agent.id === CHAT_AGENT_ID)!;

  return { get: async () => ({ ...chat, capabilities: { ...chat.capabilities, vaultAccess: setting.access } }) } as unknown as AgentDeps["config"];
}

// The active vaults a chat's allowed ones are checked against.
const ACTIVE_VAULTS = ["personal", "work"];
const WHERE_TO_ALLOW = "A person allows more vaults in Configuration → Agents → Other vaults for chats.";

function registerWrites(vaults: string[]) {
  return { db: ownedRecordsDb({}, [], ACTIVE_VAULTS), powerloom: { addRegisterRecord: async (vault: string) => (vaults.push(vault), { ok: true, value: "KI-001" }) } } as unknown as ActionContext;
}

const ISSUE = { project: "pos", kind: "issues", title: "Wrong total", text: "Sums twice." };

describe("a chat session's tools", () => {
  it("never falls back to generic SQL actions when the grant or session access is off", () => {
    const base = AGENT_DEFAULTS.find((agent) => agent.id === CHAT_AGENT_ID)!;
    const denied = { ...base, capabilities: { ...base.capabilities, integrations: { ...base.capabilities.integrations, readSql: false } } };
    for (const [deps, agent] of [[fakeDeps(), denied], [{ ...fakeDeps(), sql: null }, base], [{ ...fakeDeps(), sql: { reader: {}, connections: [] } }, base]] as const) {
      const result = chatSessionTools(deps as AgentDeps, agent, { vault: "vault-A", client: "test", sessionId: "s1" }, {} as ActionContext);
      assert.deepEqual(result.tools.filter((tool) => tool.name.startsWith("sql_")).map((tool) => tool.name), []);
      assert.deepEqual(result.offered.filter((tool) => tool.name.startsWith("sql_")), []);
    }
    assert.deepEqual(actionTools({} as ActionContext).filter((tool) => tool.name.startsWith("sql_")).map((tool) => tool.name).sort(), ["sql_databases", "sql_describe", "sql_query"]);
  });

  it("has no Azure DevOps and no GitHub tool in a vault without either, though the chat agent is granted both", () => {
    const base = AGENT_DEFAULTS.find((agent) => agent.id === CHAT_AGENT_ID)!;
    const withAdoGranted = withAdo(base);
    const granted = { ...withAdoGranted, capabilities: { ...withAdoGranted.capabilities, integrations: { ...withAdoGranted.capabilities.integrations, githubRead: true } } };
    const deps = { ...fakeDeps(), github: null } as unknown as AgentDeps;
    const names = chatTools(deps, granted, { vault: "demo", client: "test", sessionId: "s1" }, {} as ActionContext).map((tool) => tool.name);

    assert.deepEqual(names.filter((name) => ["read_work_item", "query_work_items", "list_pull_requests", "read_pull_request", "read_pr_threads", "read_test_cases"].includes(name) || name.startsWith("github_")), []);
  });

  it("binds all granted SQL readers to the session connections even if a caller supplies another vault", async () => {
    const calls: unknown[][] = [];
    const answer = { ok: true, rows: { columns: [], rows: [], truncated: false, moreResultSets: 0 } };
    const deps = fakeDeps();
    deps.sql!.reader = {
      query: async (...args: unknown[]) => (calls.push(args), answer),
      listTables: async (...args: unknown[]) => (calls.push(args), answer),
      listDatabases: async (...args: unknown[]) => (calls.push(args), answer),
    } as unknown as SqlReader;
    const chat = AGENT_DEFAULTS.find((agent) => agent.id === CHAT_AGENT_ID)!;
    const { tools, offered } = chatSessionTools(deps, chat, { vault: "vault-A", client: "test", sessionId: "s1" }, {} as ActionContext);
    const sql = tools.filter((tool) => tool.name.startsWith("sql_"));
    assert.deepEqual(sql.map((tool) => tool.name).sort(), ["sql_databases", "sql_describe", "sql_query"]);
    for (const tool of sql) {
      assert.equal("vault" in tool.input, false);
      assert.equal(offered.find((offer) => offer.name === tool.name)?.source, "Read SQL (SQL Server)");
      await tool.handler({ vault: "vault-B", connection: "pos", sql: "SELECT 1" });
    }
    assert.deepEqual(calls, [["Server=sql01"], ["Server=sql01", "SELECT 1", undefined], ["Server=sql01", undefined]]);
  });

  it("offers sql_execute only to a chat granted Local SQL, as a changing tool, with the local readers beside it", () => {
    const base = AGENT_DEFAULTS.find((agent) => agent.id === CHAT_AGENT_ID)!;
    const principal = { vault: "work", client: "test", sessionId: "s1" };

    const off = chatSessionTools(fakeDeps(), base, principal, {} as ActionContext);
    const on = chatSessionTools(fakeDeps(), withLocalSql(base), principal, {} as ActionContext);
    const execute = on.tools.find((tool) => tool.name === "sql_execute");

    assert.equal(off.tools.some((tool) => tool.name === "sql_execute"), false);
    assert.ok(execute);
    assert.equal(execute.annotations?.destructive, true);
    assert.notEqual(execute.annotations?.readOnly, true);
    assert.equal(on.offered.find((tool) => tool.name === "sql_execute")?.source, "Local SQL (change a local SQL Server)");
    assert.equal(on.offered.find((tool) => tool.name === "sql_query")?.source, "Read SQL (SQL Server)");
  });

  it("offer mongo_write only to a chat granted Local Mongo, as a changing tool, with the readers beside it", () => {
    const base = AGENT_DEFAULTS.find((agent) => agent.id === CHAT_AGENT_ID)!;
    const principal = { vault: "work", client: "test", sessionId: "s1" };
    const granted = withLocalMongo(base);

    const off = chatSessionTools(fakeDeps(), base, principal, {} as ActionContext);
    const on = chatSessionTools(fakeDeps(), granted, principal, {} as ActionContext);
    const write = on.tools.find((tool) => tool.name === "mongo_write");

    assert.equal(off.tools.some((tool) => tool.name === "mongo_write"), false);
    assert.ok(write);
    assert.equal(write.annotations?.destructive, true);
    assert.match(write.description, ASK_OR_CONFIRM);
    assert.equal(on.offered.find((tool) => tool.name === "mongo_write")?.source, "Local Mongo (change a MongoDB on this PC)");
    assert.equal(on.tools.some((tool) => tool.name === "mongo_find"), true);
    assert.equal(off.tools.some((tool) => tool.name === "mongo_seed"), false);
    assert.equal(on.tools.find((tool) => tool.name === "mongo_seed")?.annotations?.destructive, true);
    assert.match(on.tools.find((tool) => tool.name === "mongo_seed")?.description ?? "", ASK_OR_CONFIRM);
    assert.equal(on.offered.find((tool) => tool.name === "mongo_seed")?.source, "Local Mongo (change a MongoDB on this PC)");
  });

  it("have unique names, so the MCP server starts the session", () => {
    const names = sessionTools().map((tool) => tool.name);

    assert.deepEqual(names.filter((name, index) => names.indexOf(name) !== index), []);
  });

  it("are offered to the Tools tab each once, with what gave it", () => {
    const chat = AGENT_DEFAULTS.find((agent) => agent.id === CHAT_AGENT_ID)!;
    const { tools, offered } = chatSessionTools(fakeDeps(), chat, { vault: "work", client: "test", sessionId: "s1" }, {} as ActionContext);
    const sourceOf = (name: string) => offered.find((tool) => tool.name === name)?.source;

    assert.deepEqual(offered.map((tool) => tool.name), tools.map((tool) => tool.name));
    assert.equal(sourceOf("ref_read"), ACTIONS_SOURCE);
    assert.equal(sourceOf("list_repos"), "Every agent");
    assert.equal(sourceOf("sql_query"), "Read SQL (SQL Server)");
  });

  it("log every call under a kind the Tools tab names (none as Other)", () => {
    const chat = AGENT_DEFAULTS.find((agent) => agent.id === CHAT_AGENT_ID)!;
    const { offered } = chatSessionTools(fakeDeps(), chat, { vault: "work", client: "test", sessionId: "s1" }, {} as ActionContext);
    const other = offered.filter((tool) => !isOutsideTool(tool.name) && classifyToolCall(tool.name, {}).kind === "other");

    assert.deepEqual(other.map((tool) => tool.name), []);
  });

  it("mark the tools that act or save as not read-only, the browser's from its catalog", () => {
    const base = AGENT_DEFAULTS.find((agent) => agent.id === CHAT_AGENT_ID)!;
    const chat = { ...base, capabilities: { ...base.capabilities, integrations: { ...base.capabilities.integrations, [DEVHUB_INTEGRATION]: true, [ADO_INTEGRATION]: true } } };
    const deps = { ...fakeDeps(), devHub: { client: {} }, browser: { client: {}, url: "http://browser:3400", allowedOrigins: [] }, ado: { client: {} } } as unknown as AgentDeps;
    const readOnly = new Map(chatTools(deps, chat, { vault: "work", client: "test", sessionId: "s1" }, {} as ActionContext).map((tool) => [tool.name, tool.annotations?.readOnly]));

    assert.deepEqual(["browser_click", "browser_type", "browser_fill_form", "browser_open", "browser_type_secret", "start_stack", "read_test_cases"].map((name) => [name, readOnly.get(name)]).filter(([, value]) => value !== false), []);
    assert.equal(chatTools(deps, chat, { vault: "work", client: "test", sessionId: "s1" }, {} as ActionContext).find((tool) => tool.name === "http_request")?.annotations?.destructive, true);
    assert.deepEqual(["browser_snapshot", "list_services", "stack_logs", "list_secret_names", "sql_query", "list_repos"].map((name) => [name, readOnly.get(name)]).filter(([, value]) => value !== true), []);
  });

  it("include every action, the session's own reader standing in for one of the same name", () => {
    const names = new Set(sessionTools().map((tool) => tool.name));

    assert.deepEqual(ACTIONS.map((action) => actionToolName(action.name)).filter((name) => !names.has(name)), []);
  });

  it("say for every changing action what to ask, confirm or show the user first", () => {
    const silent = ACTIONS.filter((action) => action.effect !== "read" && !ASK_OR_CONFIRM.test(action.description)).map((action) => action.name);

    assert.deepEqual(silent, []);
  });

  it("are the ones the vault's POWERLOOM.md names", async () => {
    const names = new Set(sessionTools().map((tool) => tool.name));
    const named = [...(await readFile(POWERLOOM_MD, "utf8")).matchAll(/`([a-z][a-zA-Z]*(?:_[a-zA-Z]+)+)`/g)].map((match) => match[1]);

    assert.deepEqual([...new Set(named)].filter((name) => !names.has(name)), []);
  });

  it("write into the session's vault when the call names none, and let every vault tool leave it out", async () => {
    const vaults: string[] = [];
    const tool = sessionTools(registerWrites(vaults)).find((candidate) => candidate.name === "register_add")!;

    const result = await tool.handler(ISSUE);
    const required = sessionTools().filter((candidate) => "vault" in candidate.input && !candidate.input.vault.safeParse(undefined).success).map((candidate) => candidate.name);
    const globalAgentTools = ["agent_list", "agent_get"];

    assert.equal(result.isError, undefined);
    assert.deepEqual(vaults, ["work"]);
    assert.deepEqual(required, globalAgentTools);
  });

  it("write into a vault the Other vaults for chats setting allows for the session's vault", async () => {
    const vaults: string[] = [];
    const tool = sessionTools(registerWrites(vaults), vaultSetting({ access: { work: ["personal"] } })).find((candidate) => candidate.name === "register_add")!;

    const result = await tool.handler({ ...ISSUE, vault: "personal" });

    assert.equal(result.isError, undefined);
    assert.deepEqual(vaults, ["personal"]);
  });

  it("refuse a write into any other vault, naming the allowed ones and where to allow more", async () => {
    const vaults: string[] = [];
    const tools = sessionTools(registerWrites(vaults), vaultSetting({ access: { personal: ["work"], work: ["removed"] } }));

    const result = await tools.find((candidate) => candidate.name === "register_add")!.handler({ ...ISSUE, vault: "personal" });

    assert.deepEqual([result.isError, result.text], [true, `This chat can't use vault personal: it may use work. ${WHERE_TO_ALLOW}`]);
    assert.deepEqual(vaults, []);
  });

  it("apply a changed Other vaults for chats setting on the next call of an open session", async () => {
    const vaults: string[] = [];
    const setting = { access: {} as Record<string, string[]> };
    const tool = sessionTools(registerWrites(vaults), vaultSetting(setting)).find((candidate) => candidate.name === "register_add")!;

    const before = await tool.handler({ ...ISSUE, vault: "personal" });
    setting.access = { work: ["personal"] };
    const after = await tool.handler({ ...ISSUE, vault: "personal" });

    assert.equal(before.isError, true);
    assert.equal(after.isError, undefined);
    assert.deepEqual(vaults, ["personal"]);
  });

  it("refuse to act by id on another vault's item or PBI, before PowerLoom is asked", async () => {
    const asked: string[] = [];
    const powerloom = { closeItem: async () => (asked.push("closeItem"), { ok: true, value: { status: "done" } }), closePbi: async () => (asked.push("closePbi"), { ok: true, value: {} }) };
    const tools = sessionTools({ db: ownedRecordsDb({ "Q-9-001": "personal", "9": "personal" }), powerloom } as unknown as ActionContext);

    const item = await tools.find((candidate) => candidate.name === "item_close")!.handler({ itemId: "Q-9-001", adoId: null, decision: "dismiss" });
    const pbi = await tools.find((candidate) => candidate.name === "pbi_close")!.handler({ adoId: 9 });

    assert.deepEqual([item.isError, item.text], [true, `Q-9-001 isn't in a vault this chat may use (work). ${WHERE_TO_ALLOW}`]);
    assert.deepEqual([pbi.isError, pbi.text], [true, `PBI-9 isn't in a vault this chat may use (work). ${WHERE_TO_ALLOW}`]);
    assert.deepEqual(asked, []);
  });

  it("take a failure report of every tool the session is served, the agents' readers and sql_execute included, and refuse any other", async () => {
    const inserted: { tool: string }[] = [];
    const db = {
      select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
      insert: () => ({ values: (report: { tool: string }) => ({ returning: async () => (inserted.push(report), [{ id: inserted.length }]) }) }),
    };
    const report = sessionTools({ db, actor: "claude-code" } as unknown as ActionContext).find((candidate) => candidate.name === "failure_report")!;
    const failure = { kind: "tool_error", saw: "the call was refused", workaround: "continued_without", impact: "weaker_evidence" };

    const executed = await report.handler({ ...failure, tool: "sql_execute" });
    const queried = await report.handler({ ...failure, tool: "sql_query", target: "pos" });
    const other = await report.handler({ ...failure, tool: "WebSearch" });
    const notServed = await report.handler({ ...failure, tool: "start_stack" });

    assert.equal(executed.isError, undefined);
    assert.equal(queried.isError, undefined);
    assert.equal(other.isError, true);
    assert.equal(notServed.isError, true);
    assert.deepEqual(inserted.map((row) => row.tool), ["sql_execute", "sql_query"]);
  });

  it("read the code rules of the session's vault unless the call names another allowed one", async () => {
    const tools = sessionTools();
    const vaultOf = (name: string) => tools.find((candidate) => candidate.name === name)!.input.vault;

    assert.deepEqual(["codeRules_read", "codeRules_check"].filter((name) => !vaultOf(name).safeParse(undefined).success), []);
    assert.match(vaultOf("codeRules_read").description, /Left out: this chat's vault \(work\)/);
  });

  it("read a reference only when the session's vault owns it", async () => {
    const refRead = (owned: boolean) => sessionTools({ db: ownedTaskDb(owned), backlogMount: "" } as unknown as ActionContext).find((candidate) => candidate.name === "ref_read")!;
    const own = await refRead(true).handler({ ref: "TASK-RT-1-001" });
    const foreign = await refRead(false).handler({ ref: "TASK-RT-1-001" });

    assert.match(own.text, /"body": "canary"/);
    assert.deepEqual([foreign.isError, foreign.text], [true, "Nothing found for TASK-RT-1-001. Use a reference exactly as a PBI context lists it."]);
  });

  it("read a reference of a vault the Other vaults for chats setting allows, and another vault's as a missing one", async () => {
    const refRead = (ownerVault: string) => sessionTools({ db: vaultOwnedTaskDb(ownerVault), backlogMount: "" } as unknown as ActionContext, vaultSetting({ access: { work: ["personal"] } })).find((candidate) => candidate.name === "ref_read")!;

    const allowed = await refRead("personal").handler({ ref: "TASK-RT-1-001" });
    const foreign = await refRead("other").handler({ ref: "TASK-RT-1-001" });

    assert.match(allowed.text, /"body": "canary"/);
    assert.deepEqual([foreign.isError, foreign.text], [true, "Nothing found for TASK-RT-1-001. Use a reference exactly as a PBI context lists it."]);
  });

  it("keep an agent run's ref_read to the run's own vault, though the Chat agent's setting allows a chat more", async () => {
    const db = vaultOwnedTaskDb("personal");
    const chatRead = sessionTools({ db, backlogMount: "" } as unknown as ActionContext, vaultSetting({ access: { work: ["personal"] } })).find((candidate) => candidate.name === "ref_read")!;

    const chat = await chatRead.handler({ ref: "TASK-RT-1-001" });
    const run = await createReadRefTool(db, "/backlog/work").handler({ ref: "TASK-RT-1-001" });

    assert.match(chat.text, /"body": "canary"/);
    assert.deepEqual([run.isError, run.text], [true, "Nothing found for TASK-RT-1-001. Use a reference exactly as a PBI context lists it."]);
  });

  it("offer the problem report, drafted for the session's vault unless the call names another, and its send", () => {
    const tools = sessionTools();
    const named = (name: string) => tools.find((candidate) => candidate.name === name)!;

    assert.equal(named("problem_report").input.vault.safeParse(undefined).success, true);
    assert.deepEqual(Object.keys(named("problem_send").input), ["draftId"]);
    assert.equal(named("problem_send").annotations?.destructive, true);
  });

  it("captures the MCP session automatically and keeps a supplied actual chat id for record writes", async () => {
    const writes: any[] = [];
    const powerloom = { addRegisterRecord: async (vault: string, record: unknown) => (writes.push({ vault, record }), { ok: true, value: "KI-001" }), createWwwRecord: async (record: unknown) => (writes.push(record), { ok: true, value: 1 }) };
    const tools = sessionTools({ powerloom } as unknown as ActionContext);
    const result = await tools.find((tool) => tool.name === "register_add")!.handler({ project: "pos", kind: "issues", title: "Wrong total", text: "Sums twice", context: { chatId: "codex-123", sessionId: "wrong-session" } });
    assert.notEqual(result.isError, true);
    assert.deepEqual(writes[0].record.context, { chatId: "codex-123", sessionId: "s1" });
    assert.equal(writes[0].vault, "work");
    assert.equal(tools.find((tool) => tool.name === "www_create")!.input.vault.safeParse(undefined).success, true);
  });

  it("name other tools as the session sees them, with _ (vault_registers, not vault.registers)", () => {
    const dotted = ACTIONS.map((action) => action.name).filter((name) => name.includes("."));
    const pattern = new RegExp(`(?<![\\w.])(${dotted.map((name) => name.replace(/\./g, "\\.")).join("|")})(?!\\w)`);
    const texts = (action: (typeof ACTIONS)[number]) => [action.description, ...Object.values((action.input as unknown as { shape: Record<string, { description?: string }> }).shape).map((field) => field.description ?? "")];
    const named = ACTIONS.flatMap((action) => texts(action).filter((text) => pattern.test(text)).map((text) => `${action.name}: ${pattern.exec(text)?.[1]}`));

    assert.deepEqual(named, []);
  });

  it("that change PowerLoom are all in POWERLOOM.md's list of tools to ask first about", async () => {
    const text = await readFile(POWERLOOM_MD, "utf8");
    const unlisted = ACTIONS.filter((action) => action.effect !== "read").map((action) => actionToolName(action.name)).filter((name) => !text.includes(`\`${name}\``));

    assert.deepEqual(unlisted, []);
  });
});

const FLOW_TOOLS = ["flow_save", "flow_move", "flow_delete", "flow_run", "flow_cancel", "flow_rerun", "flow_startOver", "flow_list", "flow_get", "flow_executions", "flow_execution"];
const SCOPE_INPUTS = ["flowId", "executionId"];

function flowActions() {
  return ACTIONS.filter((action) => action.name.startsWith("flow."));
}

function sessionToolByName(name: string) {
  return sessionTools().find((tool) => tool.name === name)!;
}

describe("a chat session's Flow tools", () => {
  it("are every flow action, each registered and in the MCP tool list", () => {
    const names = new Set(sessionTools().map((tool) => tool.name));

    assert.deepEqual(flowActions().map((action) => actionToolName(action.name)).sort(), [...FLOW_TOOLS].sort());
    assert.deepEqual(FLOW_TOOLS.filter((name) => !names.has(name)), []);
  });

  it("mark the readers read-only and the writers not", () => {
    const readOnly = (action: (typeof ACTIONS)[number]) => sessionToolByName(actionToolName(action.name)).annotations?.readOnly === true;

    assert.deepEqual(flowActions().filter((action) => (action.effect === "read") !== readOnly(action)).map((action) => action.name), []);
    assert.deepEqual(flowActions().filter((action) => action.effect === "read").map((action) => action.name).sort(), ["flow.execution", "flow.executions", "flow.get", "flow.list"]);
  });

  it("say in every writer's description what to ask, confirm, show or offer first", () => {
    const writers = FLOW_TOOLS.map(sessionToolByName).filter((tool) => tool.annotations?.readOnly !== true);

    assert.equal(writers.length, 7);
    assert.deepEqual(writers.filter((tool) => !ASK_OR_CONFIRM.test(tool.description)).map((tool) => tool.name), []);
  });

  it("let task_list and run_list narrow to a flow or an execution, and say how to find their ids", () => {
    for (const name of ["task_list", "run_list"]) {
      const tool = sessionToolByName(name);

      assert.deepEqual(SCOPE_INPUTS.filter((key) => !(key in tool.input)), [], name);
      assert.match(tool.description, /flowId \(flow_list\)/, name);
      assert.match(tool.description, /executionId \(flow_executions/, name);
    }
  });

  it("are all named in the vault's POWERLOOM.md, with the scopes of the two lists", async () => {
    const text = await readFile(POWERLOOM_MD, "utf8");

    assert.deepEqual(FLOW_TOOLS.filter((name) => !text.includes(`\`${name}\``)), []);
    assert.match(text, /`task_list` with `flowId` or `executionId`/);
    assert.match(text, /`run_list` with `flowId` or `executionId`/);
  });
});
