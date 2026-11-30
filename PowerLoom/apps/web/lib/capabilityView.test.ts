import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { capabilityTools, connectionsByTool, inOrderOf, selectedGroup, toolOwners, toolSortOf } from "./capabilityView";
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
    assert.equal(groups.length, 17);
    assert.deepEqual(groups[1].tools.map((tool) => tool.name), ["sql_query", "sql_describe"]);
  });

  it("brings unused tools first when least used, and orders by name when asked", () => {
    assert.deepEqual(capabilityTools(ROWS, "least", []).find((group) => group.key === "data")?.tools.map((tool) => tool.name), ["sql_describe", "sql_query"]);
    assert.deepEqual(capabilityTools(ROWS, "name", []).slice(0, 4).map((group) => group.name), ["Azure", "Azure DevOps", "Browser", "Built-in (Claude, Codex)"]);
  });

  it("puts the owned tools in Actions, after the sorted groups and before Other, with their owning agent", () => {
    const actions = [{ key: "writeRefinement", label: "Write refinements", owner: "better-refinement", ownerName: "Better Refinement" }];
    const rows = [...ROWS, row("write_refinement", "Write refinements", 50), row("mystery_tool", "PowerLoom commands", 9)];

    const groups = capabilityTools(rows, "most", actions);

    assert.deepEqual(groups.slice(-2).map((group) => [group.key, group.tools.map((tool) => tool.name).join(",")]), [["actions", "write_refinement"], ["other", "mystery_tool"]]);
    assert.deepEqual([...toolOwners(rows, actions)], [["write_refinement", "Better Refinement"]]);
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
  it("takes the group the URL names, else the first in order", () => {
    const groups = capabilityTools(ROWS, "most", []);

    assert.equal(selectedGroup(groups, "tasks").key, "tasks");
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
