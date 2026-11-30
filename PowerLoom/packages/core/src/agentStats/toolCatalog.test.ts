import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { CatalogTool } from "../models/CatalogTool";
import type { ToolCallCount } from "../models/ToolCallCount";
import { declarationOf } from "../userActions/declarationOf";
import { BUILT_IN_CATALOG_TOOLS } from "./builtInTools";
import { BUILT_IN_TOOLS } from "./capabilityGroups";
import { CATALOG_TOOLS } from "./toolCatalog.generated";
import { LOGGED_ACCESS_SOURCE, SYSTEM_HOLDER } from "./loggedAccess";
import { agentsOf, EVERY_AGENT, isOfferedToChats, SEEN_IN_CALLS_ONLY, toolCatalog } from "./toolCatalog";

function count(tool: string, ok: number, failed: number, callers: string[]): ToolCallCount {
  return { tool, kind: "other", calls: ok + failed, ok, refused: 0, denied: 0, failed, callers };
}

function agent(id: string, integrations: Record<string, boolean> = {}, settings: Partial<AgentDefinition> = {}): AgentDefinition {
  return { id, canAssign: [], skills: [], capabilities: { webAccess: false, integrations }, ...settings } as unknown as AgentDefinition;
}

function defined(name: string, source: string, grants: string[] | null, chatGrants: string[] | null, changes: Partial<CatalogTool> = {}): CatalogTool {
  return { name, summary: `${name}.`, source, grants, chatGrants, ...changes };
}

const DEFINITIONS = [
  defined("write_result", EVERY_AGENT, [], null),
  defined("sql_query", "Read SQL (SQL Server)", ["readSql", "localSql"], ["readSql"], { annotations: { readOnly: true } }),
  defined("sql_execute", "Local SQL (change)", ["localSql"], null, { annotations: { readOnly: false } }),
  defined("ref_read", "PowerLoom commands", null, [], { annotations: { readOnly: true } }),
  defined("mongo_seed", "Read Azure", null, ["readMongo+localMongo"]),
  defined("task_create", "PowerLoom commands", ["canAssign"], []),
];

const AGENTS = [agent("planning", { readSql: true }, { canAssign: ["research"] }), agent("research", { localSql: true }), agent("chat", { readSql: true, readMongo: true })];

describe("toolCatalog", () => {
  it("lists every tool the definitions have, with no run, offer or call, every agent's tools first", () => {
    const rows = toolCatalog([], [], [], AGENTS, DEFINITIONS);

    assert.deepEqual(rows.map((row) => [row.name, row.calls]), [["write_result", 0], ["sql_execute", 0], ["ref_read", 0], ["task_create", 0], ["mongo_seed", 0], ["sql_query", 0]]);
  });

  it("lists the generated catalog and the coding CLIs' built-ins when no definitions are given, each tool once, held by nobody while no agent is listed", () => {
    const rows = toolCatalog([], [], []);

    assert.equal(rows.length, CATALOG_TOOLS.length + BUILT_IN_CATALOG_TOOLS.length);
    assert.equal(new Set(rows.map((row) => row.name)).size, rows.length);
    assert.ok(rows.length > 250, `only ${rows.length} tools`);
    assert.ok(rows.every((row) => row.holders.length === 0));
  });

  it("holds a tool for the agents whose Config grants it, the chat agent by what chats are given, and for none when no agent is", () => {
    const rows = toolCatalog([], [], [], AGENTS, DEFINITIONS);

    assert.deepEqual(rows.map((row) => [row.name, row.holders.join(",")]), [
      ["write_result", "planning,research"],
      ["sql_execute", "research"],
      ["ref_read", "chat"],
      ["task_create", "chat,planning"],
      ["mongo_seed", ""],
      ["sql_query", "chat,planning,research"],
    ]);
  });

  it("offers a tool to chats when the chat agent holds it", () => {
    const rows = new Map(toolCatalog([], [], [], AGENTS, DEFINITIONS).map((row) => [row.name, isOfferedToChats(row)]));

    assert.deepEqual([rows.get("sql_query"), rows.get("sql_execute"), rows.get("ref_read"), rows.get("write_result")], [true, false, true, false]);
  });

  it("takes whether a tool reads, writes or deletes from its definition, else from its offer", () => {
    const offers = [{ holder: "planning", offeredAt: "", tools: [{ name: "sql_query", summary: "Run one query.", source: "Read SQL (SQL Server)", annotations: { readOnly: false } }, { name: "custom_mcp_tool", summary: "A tool from elsewhere.", source: "Skills", annotations: { readOnly: true } }] }];

    const rows = new Map(toolCatalog(offers, [], [], AGENTS, DEFINITIONS).map((row) => [row.name, row.annotations]));

    assert.deepEqual(rows.get("sql_query"), { readOnly: true });
    assert.deepEqual(rows.get("custom_mcp_tool"), { readOnly: true });
  });

  it("adds a tool only offered (a vault's own action) with the holders of its offers, and leaves a defined tool to the Config", () => {
    const offers = [
      { holder: "planning", offeredAt: "", tools: [{ name: "custom_echo", summary: "Echo.", source: "Custom actions" }, { name: "write_result", summary: "Record the result.", source: EVERY_AGENT }] },
      { holder: "chat", offeredAt: "", tools: [{ name: "custom_echo", summary: "Echo.", source: "Custom actions" }] },
    ];

    const rows = new Map(toolCatalog(offers, [], [], [], DEFINITIONS).map((row) => [row.name, row]));

    assert.deepEqual([rows.get("custom_echo")?.holders, rows.get("write_result")?.holders], [["chat", "planning"], []]);
    assert.equal(isOfferedToChats(rows.get("custom_echo")!), true);
  });

  it("lists the vault's own actions from their manifests, held by the agents granted them as they declare themselves now", () => {
    const echo = { name: "echo", version: "1", description: "Echo a line back. Second sentence.", effect: "read" as const, declares: { reads: [], writes: [], hosts: [], secrets: [] }, needsPersonYes: false };
    const listing = { vault: "work", loadedAt: "", actions: [echo, { ...echo, name: "changed" }], errors: [] };
    const granted = (id: string, key: string, declaration: string) => agent(id, { [key]: true }, { capabilities: { webAccess: false, integrations: { [key]: true }, actionGrants: { [key]: declaration } } } as Partial<AgentDefinition>);
    const agents = [granted("planning", "action:work/echo", declarationOf(echo)), granted("chat", "action:work/echo", declarationOf(echo)), granted("research", "action:work/changed", "an older declaration")];
    const offers = [{ holder: "planning", offeredAt: "", tools: [{ name: "custom_echo", summary: "Echo.", source: "Custom actions", parameters: [{ name: "line", type: "string", required: true, description: "What to echo" }] }] }];

    const rows = new Map(toolCatalog(offers, [], [], agents, [], listing).map((row) => [row.name, row]));

    assert.deepEqual([...rows.keys()].sort(), ["custom_changed", "custom_echo"]);
    assert.deepEqual([rows.get("custom_echo")?.holders, rows.get("custom_echo")?.summary, rows.get("custom_echo")?.annotations], [["chat", "planning"], "Echo a line back.", { readOnly: true }]);
    assert.equal(rows.get("custom_echo")?.parameters?.[0].name, "line");
    assert.deepEqual(rows.get("custom_changed")?.holders, []);
  });

  it("gives a tool its calls in the period, 0 for the others, and a tool only seen in calls last", () => {
    const rows = toolCatalog([], [count("sql_query", 1, 1, ["planning", "chat"]), count("azure_storage_list", 1, 0, ["chat"])], [], AGENTS, DEFINITIONS);

    assert.deepEqual(rows.map((row) => [row.name, row.source === SEEN_IN_CALLS_ONLY, row.calls, row.failed]), [
      ["write_result", false, 0, 0],
      ["sql_execute", false, 0, 0],
      ["ref_read", false, 0, 0],
      ["task_create", false, 0, 0],
      ["mongo_seed", false, 0, 0],
      ["sql_query", false, 2, 1],
      ["azure_storage_list", true, 1, 0],
    ]);
    assert.deepEqual(rows.find((row) => row.name === "sql_query")?.callers, ["planning", "chat"]);
  });

  it("counts the calls of a removed tool under the tool that replaced it and lists no row for the old name", () => {
    const definitions = [defined("vault_registers", "PowerLoom commands", null, []), defined("vault_notes", "PowerLoom commands", null, [])];
    const counts = [count("list_open_records", 3, 1, ["tech-writer"]), count("vault_registers", 5, 0, ["chat", "vault-review"]), count("list_notes", 2, 0, ["vault-review"]), count("list_register", 1, 0, ["chat"])];
    const rows = toolCatalog([], counts, [], [], definitions);
    const registers = rows.find((row) => row.name === "vault_registers");

    assert.deepEqual(rows.map((row) => row.name).sort(), ["vault_notes", "vault_registers"]);
    assert.deepEqual([registers?.calls, registers?.ok, registers?.failed, registers?.callers], [10, 9, 1, ["chat", "tech-writer", "vault-review"]]);
    assert.equal(rows.find((row) => row.name === "vault_notes")?.calls, 2);
  });

  it("lists no row for a removed tool a stored offer still names", () => {
    const definitions = [defined("skill_get", "PowerLoom commands", null, [])];
    const offer = { holder: "planning", offeredAt: "2026-11-01T00:00:00Z", tools: [{ name: "use_skill", summary: "Load.", source: "Skills" }] };
    const rows = toolCatalog([offer], [count("use_skill", 4, 0, ["planning"])], [], [], definitions);

    assert.deepEqual(rows.map((row) => [row.name, row.calls]), [["skill_get", 4]]);
  });

  it("still lists a removed name that has no replacement as seen in calls only", () => {
    const rows = toolCatalog([], [count("report_bug", 2, 0, ["planning"])], [], [], DEFINITIONS);

    assert.equal(rows.find((row) => row.name === "report_bug")?.source, SEEN_IN_CALLS_ONLY);
  });

  it("gives a tool only seen in calls its description and parameters from when it was last offered", () => {
    const parameters = [{ name: "url", type: "string", required: true, description: "The page" }];
    const known = [{ name: "save_document_notes", summary: "Save what a web page says.", source: EVERY_AGENT, parameters, annotations: { readOnly: false } }];

    const [row] = toolCatalog([], [count("save_document_notes", 1, 0, ["better-research"])], known, [], []);

    assert.deepEqual([row.summary, row.source, row.holders, row.parameters, row.annotations], ["Save what a web page says.", SEEN_IN_CALLS_ONLY, [], parameters, { readOnly: false }]);
  });

  it("takes each offered tool's source and summary from its newest offer and still merges the holders", () => {
    const offers = [
      { holder: "implementation", offeredAt: "2026-11-01T08:00:00Z", tools: [{ name: "custom_open", summary: "Open a page (old).", source: "DevHub (run services)" }] },
      { holder: "planning", offeredAt: "2026-11-05T08:00:00Z", tools: [{ name: "custom_open", summary: "Open a page (new).", source: "Browser" }] },
    ];

    const rows = toolCatalog(offers, [], [], [], []);

    assert.deepEqual(rows.map((row) => [row.name, row.source, row.summary, row.holders.join(",")]), [["custom_open", "Browser", "Open a page (new).", "implementation,planning"]]);
  });

  it("keeps the newest recorded parameters and annotations of an offered tool when a newer offer was recorded without them, and null when none has them", () => {
    const parameters = [{ name: "url", type: "string", required: true, description: "The page." }];
    const offers = [
      { holder: "implementation", offeredAt: "2026-11-01T08:00:00Z", tools: [{ name: "skill_open_page", summary: "Open a page.", source: "Browser", parameters, annotations: { readOnly: false } }] },
      { holder: "planning", offeredAt: "2026-11-05T08:00:00Z", tools: [{ name: "skill_open_page", summary: "Open a page.", source: "Browser" }, { name: "skill_hand_on", summary: "Hand on.", source: EVERY_AGENT }] },
    ];

    const rows = toolCatalog(offers, [], [], [], []);

    assert.deepEqual(rows.find((row) => row.name === "skill_open_page")?.parameters, parameters);
    assert.equal(rows.find((row) => row.name === "skill_hand_on")?.parameters, null);
    assert.deepEqual(rows.find((row) => row.name === "skill_open_page")?.annotations, { readOnly: false });
    assert.equal(rows.find((row) => row.name === "skill_hand_on")?.annotations, null);
  });

  it("shows the agents that called a tool seen only in calls, with a description saying it is not in the tool list", () => {
    const [row] = toolCatalog([], [count("mystery_tool", 2, 0, ["planning", "chat"])], [], AGENTS, []);

    assert.deepEqual([row.summary, row.holders, agentsOf(row)], ["Not in PowerLoom's tool list; seen in runs.", [], ["planning", "chat"]]);
  });

  it("shows the agents whose Config grants a tool, whoever called it", () => {
    const [row] = toolCatalog([], [count("sql_query", 1, 0, ["chat"])], [], AGENTS, [DEFINITIONS[1]]);

    assert.deepEqual(agentsOf(row), ["chat", "planning", "research"]);
  });

  describe("a name only the access log has", () => {
    it("keeps the kind of its rows, and shows PowerLoom's cleanup job as logged access held by PowerLoom", () => {
      const rows = toolCatalog([], [{ ...count("cleanup", 3, 0, ["cleanup"]), kind: "cleanup" }, { ...count("use_skill", 2, 0, ["coder"]), kind: "skills" }], [], [], []);
      const cleanup = rows.find((row) => row.name === "cleanup");
      const skill = rows.find((row) => row.name === "use_skill");

      assert.equal(cleanup?.summary, "PowerLoom's own cleanup job (not an agent tool): what it removed is logged here.");
      assert.equal(cleanup?.source, LOGGED_ACCESS_SOURCE);
      assert.deepEqual(agentsOf(cleanup!), [SYSTEM_HOLDER]);
      assert.equal(skill?.kind, "skills");
      assert.equal(skill?.source, SEEN_IN_CALLS_ONLY);
    });
  });

  describe("the built-in tools", () => {
    const coder = agent("coder", {}, { capabilities: { webAccess: true, readCode: true, editCode: true, shell: true, subAgents: false, integrations: {} } } as Partial<AgentDefinition>);
    const reader = agent("reader", {}, { capabilities: { webAccess: false, readCode: true, integrations: {} } } as Partial<AgentDefinition>);
    const quarantined = agent("inspector", { onlyGranted: true }, { capabilities: { webAccess: false, integrations: { onlyGranted: true } } });
    const holders = (name: string) => toolCatalog([], [], [], [coder, reader, quarantined]).find((row) => row.name === name)?.holders;

    it("are listed without a call, each held by the agents whose capabilities grant it and by no quarantined agent without them", () => {
      assert.deepEqual(holders("Read"), ["coder", "reader"]);
      assert.deepEqual(holders("Bash"), ["coder"]);
      assert.deepEqual(holders("WebSearch"), ["coder"]);
      assert.deepEqual(holders("web_search"), ["coder"]);
      assert.deepEqual(holders("Agent"), []);
    });

    it("have a row, with a description, for every name the capability groups know", () => {
      const rows = toolCatalog([], [], [], [coder]);

      BUILT_IN_TOOLS.forEach((name) => assert.ok(rows.find((row) => row.name === name)?.summary, `${name} has no catalog row or description`));
    });

    it("give Skill to the agents of the plan and build writers, which get GSD's workflows", () => {
      const planner = agent("planning", { writePlan: true });
      const builder = agent("implementation", { writeImplementation: true });

      assert.deepEqual(toolCatalog([], [], [], [coder, planner, builder]).find((row) => row.name === "Skill")?.holders, ["implementation", "planning"]);
    });

    it("hold Codex's sub-agent call for the agents with the sub-agents grant", () => {
      const delegator = agent("planning", {}, { capabilities: { subAgents: true, integrations: {} } } as Partial<AgentDefinition>);
      const row = toolCatalog([], [], [], [coder, delegator]).find((entry) => entry.name === "codex_collab_tool_call");

      assert.equal(row?.source, "Built-in (Codex)");
      assert.equal(row?.summary, "Starts or talks to the run's own Codex sub-agents.");
      assert.deepEqual(row?.holders, ["planning"]);
    });

    it("take their calls onto the same row, and leave out the tools the SDK retired", () => {
      const rows = toolCatalog([], [count("Bash", 2, 0, ["coder"]), count("MultiEdit", 1, 0, ["coder"])], [], [coder]);

      assert.equal(rows.find((row) => row.name === "Bash")?.calls, 2);
      assert.equal(rows.find((row) => row.name === "Bash")?.source, "Built-in (Claude, Codex)");
      assert.equal(BUILT_IN_CATALOG_TOOLS.some((tool) => tool.name === "MultiEdit" || tool.name === "Task"), false);
    });
  });
});
