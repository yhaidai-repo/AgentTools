import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { capabilityTools, connectionsByTool, groupsOfVault, inOrderOf, selectedGroup, toolOwners, toolSortOf } from "./capabilityView";
import { toolCatalog, type ToolCatalogRow } from "./toolUsage";

function row(name: string, source: string, calls: number): ToolCatalogRow {
  return { name, summary: "", source, holders: [], kind: null, parameters: null, annotations: null, calls, ok: calls, refused: 0, denied: 0, failed: 0, callers: [] };
}

const ROWS = [
  row("sql_query", "Read SQL (SQL Server)", 2),
  row("sql_describe", "Read SQL (SQL Server)", 0),
  row("browser_open", "Browser (recorded)", 5),
  row("task_create", "PowerLoom commands", 1),
];

describe("groupsOfVault", () => {
  const rows = toolCatalog([], [], []);
  const keysOf = (calls: Map<string, number>, integrations: { ado: boolean; github: boolean }) => groupsOfVault(capabilityTools(rows.map((entry) => ({ ...entry, calls: calls.get(entry.name) ?? 0 })), "name", []), integrations).map((group) => group.key);

  it("has no Azure DevOps and no GitHub group in a vault without either", () => {
    const keys = keysOf(new Map(), { ado: false, github: false });

    assert.equal(keys.includes("azureDevOps"), false);
    assert.equal(keys.includes("github"), false);
    assert.equal(keys.includes("code"), true);
  });

  it("has each group only in a vault with its integration", () => {
    assert.deepEqual(keysOf(new Map(), { ado: true, github: false }).filter((key) => key === "azureDevOps" || key === "github"), ["azureDevOps"]);
    assert.deepEqual(keysOf(new Map(), { ado: false, github: true }).filter((key) => key === "azureDevOps" || key === "github"), ["github"]);
    assert.deepEqual(keysOf(new Map(), { ado: true, github: true }).filter((key) => key === "azureDevOps" || key === "github").sort(), ["azureDevOps", "github"]);
  });

  it("keeps a group the vault called in the period, though it has no integration now", () => {
    const keys = keysOf(new Map([["read_work_item", 3]]), { ado: false, github: false });

    assert.equal(keys.includes("azureDevOps"), true);
  });
});

describe("capabilityTools", () => {
  it("orders the groups by their calls, most first, keeping their own order on equal calls, and leaves out an empty Other", () => {
    const groups = capabilityTools(ROWS, "most", []);

    assert.deepEqual(groups.slice(0, 4).map((group) => [group.key, group.calls]), [["browser", 5], ["data", 2], ["work", 1], ["code", 0]]);
    assert.equal(groups.length, 16);
    assert.deepEqual(groups[1].tools.map((tool) => tool.name), ["sql_query", "sql_describe"]);
  });

  it("brings unused tools first when least used, and orders by name when asked", () => {
    assert.deepEqual(capabilityTools(ROWS, "least", []).find((group) => group.key === "data")?.tools.map((tool) => tool.name), ["sql_describe", "sql_query"]);
    assert.deepEqual(capabilityTools(ROWS, "name", []).slice(0, 4).map((group) => group.name), ["Administration", "Azure", "Azure DevOps", "Browser"]);
  });

  it("puts the owned tools in Actions, after the sorted groups and before Other, with their owning agent", () => {
    const actions = [{ key: "writeRefinement", label: "Write refinements", owner: "better-refinement", ownerName: "Refinement" }];
    const rows = [...ROWS, row("write_refinement", "Write refinements", 50), row("mystery_tool", "PowerLoom commands", 9)];

    const groups = capabilityTools(rows, "most", actions);

    assert.deepEqual(groups.slice(-2).map((group) => [group.key, group.tools.map((tool) => tool.name).join(",")]), [["actions", "write_refinement"], ["other", "mystery_tool"]]);
    assert.deepEqual([...toolOwners(rows, actions)], [["write_refinement", "Refinement"]]);
  });

  it("keeps the vault tools of owned grants in Vault, with no owner tag", () => {
    const actions = [{ key: "reviewVault", label: "Review a vault", owner: "vault-review", ownerName: "Vault review" }];
    const rows = [row("list_due_facts", "Review a vault", 1), row("request_actualization", "Review a vault", 1), row("vault_registers", "Review a vault", 5), row("write_review_summary", "Review a vault", 2)];

    const groups = capabilityTools(rows, "name", actions);

    assert.deepEqual(groups.find((group) => group.key === "vault")?.tools.map((tool) => tool.name), ["list_due_facts", "request_actualization", "vault_registers"]);
    assert.deepEqual(groups.find((group) => group.key === "actions")?.tools.map((tool) => tool.name), ["write_review_summary"]);
    assert.deepEqual([...toolOwners(rows, actions)], [["write_review_summary", "Vault review"]]);
  });

  it("groups the user actions on their own, after the sorted groups and before Actions and Other, only when there are any", () => {
    const rows = [...ROWS, row("custom_echo", "Custom actions", 40), row("mystery_tool", "PowerLoom commands", 9)];

    const groups = capabilityTools(rows, "most", []);

    assert.deepEqual(groups.slice(-2).map((group) => [group.name, group.tools.map((tool) => tool.name).join(",")]), [["Custom actions", "custom_echo"], ["Other", "mystery_tool"]]);
    assert.equal(capabilityTools(ROWS, "most", []).some((group) => group.key === "custom"), false);
  });

  it("counts every tool PowerLoom has in its group, with nothing offered or called", () => {
    const rows = toolCatalog([], [], []);

    const groups = capabilityTools(rows, "name", []);
    const counted = groups.filter((group) => group.key !== "other" && group.key !== "custom" && group.key !== "actions" && group.key !== "builtin");

    assert.equal(groups.reduce((sum, group) => sum + group.tools.length, 0), rows.length);
    assert.deepEqual(counted.filter((group) => group.tools.length < 2).map((group) => group.name), []);
  });

  it("sorts the SDK built-ins, the administration commands and the docs tools into their own groups, leaving Other small", () => {
    const rows = [row("Bash", "Seen in calls only", 4), row("Read", "Seen in calls only", 3), row("agent_create", "PowerLoom commands", 0), row("skill_save", "PowerLoom commands", 0), row("settings_get", "PowerLoom commands", 0), row("search_docs", "Every agent", 1), row("mystery_tool", "PowerLoom commands", 0)];

    const groups = capabilityTools(rows, "name", []);
    const toolsOf = (key: string) => groups.find((group) => group.key === key)?.tools.map((tool) => tool.name);

    assert.deepEqual(toolsOf("builtin"), ["Bash", "Read"]);
    assert.deepEqual(toolsOf("admin"), ["agent_create", "settings_get", "skill_save"]);
    assert.deepEqual(toolsOf("vault"), ["search_docs"]);
    assert.deepEqual(toolsOf("other"), ["mystery_tool"]);
  });

  it("leaves no tool PowerLoom defines in Other", () => {
    const groups = capabilityTools(toolCatalog([], [], []), "name", []);

    assert.equal(groups.some((group) => group.key === "other"), false);
  });

  it("shows Other last when a tool fits no group", () => {
    const groups = capabilityTools([...ROWS, row("mystery_tool", "PowerLoom commands", 9)], "most", []);

    assert.deepEqual(groups.at(-1)?.tools.map((tool) => tool.name), ["mystery_tool"]);
  });
});

describe("selectedGroup", () => {
  it("shows the Work group in three sections in order, each sorted by the chosen sort, and no sections elsewhere", () => {
    const rows = [row("flow_run", "PowerLoom commands", 1), row("task_create", "PowerLoom commands", 9), row("pbi_get", "PowerLoom commands", 2), row("start_agent", "Agents it may start", 0), row("task_edit", "PowerLoom commands", 3), row("sql_query", "Read SQL (SQL Server)", 0)];

    const groups = capabilityTools(rows, "most", []);
    const sectionsOf = (key: string) => groups.find((group) => group.key === key)?.sections.map((section) => [section.title, section.tools.map((tool) => tool.name)]);

    assert.deepEqual(sectionsOf("work"), [["PBIs and bugs", ["pbi_get"]], ["Tasks", ["task_create", "task_edit"]], ["Flows and coordination", ["flow_run", "start_agent"]]]);
    assert.deepEqual(sectionsOf("data"), [[null, ["sql_query"]]]);
    assert.equal(groups.find((group) => group.key === "admin")?.tools.some((tool) => tool.name === "start_agent"), false);
  });

  it("opens Work for the keys of the groups it replaced", () => {
    const groups = capabilityTools(ROWS, "most", []);

    assert.equal(selectedGroup(groups, "tasks").key, "work");
    assert.equal(selectedGroup(groups, "workItems").key, "work");
  });

  it("takes the group the URL names, else the first in order", () => {
    const groups = capabilityTools(ROWS, "most", []);

    assert.equal(selectedGroup(groups, "work").key, "work");
    assert.equal(selectedGroup(groups, "nope").key, "browser");
    assert.equal(selectedGroup(groups, undefined).key, "browser");
  });
});

describe("a view filtered to one agent", () => {
  const FILTERED = [row("task_create", "PowerLoom commands", 1), row("sql_describe", "Read SQL (SQL Server)", 0)];

  it("keeps the order of the unfiltered groups, whatever the filtered calls would rank", () => {
    const unfiltered = capabilityTools(ROWS, "most", []);
    const filtered = inOrderOf(capabilityTools(FILTERED, "most", []), unfiltered.map((group) => group.key));

    assert.deepEqual(filtered.map((group) => group.key), unfiltered.map((group) => group.key).filter((key) => filtered.some((group) => group.key === key)));
    assert.ok(capabilityTools(FILTERED, "most", []).map((group) => group.key).join() !== filtered.map((group) => group.key).join());
  });

  it("opens on the first group that holds a tool, not on an empty first group", () => {
    const groups = inOrderOf(capabilityTools(FILTERED, "most", []), capabilityTools(ROWS, "most", []).map((group) => group.key));

    assert.equal(groups[0].tools.length, 0);
    assert.equal(selectedGroup(groups, undefined).tools.length > 0, true);
    assert.equal(selectedGroup(groups, groups[0].key).key, groups[0].key);
  });
});

describe("toolSortOf", () => {
  it("defaults to most used", () => {
    assert.equal(toolSortOf(undefined), "most");
    assert.equal(toolSortOf("least"), "least");
    assert.equal(toolSortOf("other"), "most");
  });
});

describe("connectionsByTool", () => {
  it("keeps each tool's connections in the query's order", () => {
    const counts = [
      { tool: "sql_query", kind: "sql", resource: "Main", target: "srv/db", calls: 3 },
      { tool: "mongo_find", kind: "mongo", resource: "Docs", target: "cluster", calls: 2 },
      { tool: "sql_query", kind: "sql", resource: "Reports", target: "srv/rep", calls: 1 },
    ];

    assert.deepEqual(connectionsByTool(counts).get("sql_query")?.map((count) => count.resource), ["Main", "Reports"]);
  });
});
