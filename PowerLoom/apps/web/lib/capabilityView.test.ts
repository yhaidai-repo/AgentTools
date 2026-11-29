import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { capabilityTools, connectionsByTool, selectedGroup, toolOwners, toolSortOf } from "./capabilityView";
import { toolCatalog, type ToolCatalogRow } from "./toolUsage";

function row(name: string, source: string, calls: number): ToolCatalogRow {
  return { name, summary: "", source, holders: [], parameters: null, annotations: null, calls, ok: calls, refused: 0, denied: 0, failed: 0, callers: [] };
}

const ROWS = [
  row("sql_query", "Read SQL (SQL Server)", 2),
  row("sql_describe", "Read SQL (SQL Server)", 0),
  row("browser_open", "Browser (recorded)", 5),
  row("task_create", "PowerLoom commands", 1),
];

describe("capabilityTools", () => {
  it("orders the groups by their calls, most first, keeping their own order on equal calls, and leaves out an empty Other", () => {
    const groups = capabilityTools(ROWS, "most", []);

    assert.deepEqual(groups.slice(0, 4).map((group) => [group.key, group.calls]), [["browser", 5], ["data", 2], ["tasks", 1], ["code", 0]]);
    assert.equal(groups.length, 14);
    assert.deepEqual(groups[1].tools.map((tool) => tool.name), ["sql_query", "sql_describe"]);
  });

  it("brings unused tools first when least used, and orders by name when asked", () => {
    assert.deepEqual(capabilityTools(ROWS, "least", []).find((group) => group.key === "data")?.tools.map((tool) => tool.name), ["sql_describe", "sql_query"]);
    assert.deepEqual(capabilityTools(ROWS, "name", []).slice(0, 4).map((group) => group.name), ["Azure", "Azure DevOps", "Browser", "Code and repos"]);
  });

  it("puts the owned tools in Actions, after the sorted groups and before Other, with their owning agent", () => {
    const actions = [{ key: "writeRefinement", label: "Write refinements", owner: "better-refinement", ownerName: "Better Refinement" }];
    const rows = [...ROWS, row("write_refinement", "Write refinements", 50), row("settings_get", "PowerLoom commands", 9)];

    const groups = capabilityTools(rows, "most", actions);

    assert.deepEqual(groups.slice(-2).map((group) => [group.key, group.tools.map((tool) => tool.name).join(",")]), [["actions", "write_refinement"], ["other", "settings_get"]]);
    assert.deepEqual([...toolOwners(rows, actions)], [["write_refinement", "Better Refinement"]]);
  });

  it("groups the user actions on their own, after the sorted groups and before Actions and Other, only when there are any", () => {
    const rows = [...ROWS, row("custom_echo", "Custom actions", 40), row("settings_get", "PowerLoom commands", 9)];

    const groups = capabilityTools(rows, "most", []);

    assert.deepEqual(groups.slice(-2).map((group) => [group.name, group.tools.map((tool) => tool.name).join(",")]), [["Custom actions", "custom_echo"], ["Other", "settings_get"]]);
    assert.equal(capabilityTools(ROWS, "most", []).some((group) => group.key === "custom"), false);
  });

  it("counts every tool PowerLoom has in its group, with nothing offered or called", () => {
    const rows = toolCatalog([], [], []);

    const groups = capabilityTools(rows, "name", []);
    const counted = groups.filter((group) => group.key !== "other" && group.key !== "custom" && group.key !== "actions");

    assert.equal(groups.reduce((sum, group) => sum + group.tools.length, 0), rows.length);
    assert.deepEqual(counted.filter((group) => group.tools.length < 2).map((group) => group.name), []);
  });

  it("shows Other last when a tool fits no group", () => {
    const groups = capabilityTools([...ROWS, row("settings_get", "PowerLoom commands", 9)], "most", []);

    assert.deepEqual(groups.at(-1)?.tools.map((tool) => tool.name), ["settings_get"]);
  });
});

describe("selectedGroup", () => {
  it("takes the group the URL names, else the first in order", () => {
    const groups = capabilityTools(ROWS, "most", []);

    assert.equal(selectedGroup(groups, "tasks").key, "tasks");
    assert.equal(selectedGroup(groups, "nope").key, "browser");
    assert.equal(selectedGroup(groups, undefined).key, "browser");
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
