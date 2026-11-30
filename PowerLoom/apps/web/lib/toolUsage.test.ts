import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { accessAgentChoices } from "@powerloom/core";
import { agentSelection, ALL_AGENTS, toolsOfAgent, type ToolCatalogRow } from "./toolUsage";

function row(name: string, holders: string[], calls: number): ToolCatalogRow {
  return { name, summary: "", source: "Every agent", holders, kind: null, parameters: null, annotations: null, calls, ok: calls, refused: 0, denied: 0, failed: 0, callers: [] };
}

describe("toolsOfAgent", () => {
  const rows = [row("write_result", ["better-research", "design"], 0), row("sql_query", ["chat"], 0), row("azure_storage_list", [], 2)];

  it("keeps every tool for all agents", () => {
    assert.equal(toolsOfAgent(rows, ALL_AGENTS).length, 3);
  });

  it("keeps the chosen agent's tools, used or not, and what it called", () => {
    assert.deepEqual(toolsOfAgent(rows, "design").map((entry) => entry.name), ["write_result", "azure_storage_list"]);
  });
});

describe("the agent filter", () => {
  const choices = accessAgentChoices(["inspector", "coordinator", "report-desk", "inspector"]);

  it("lists all agents, the chat and every configured agent once, whether or not it called a tool", () => {
    assert.deepEqual(choices, [ALL_AGENTS, "chat", "coordinator", "inspector", "report-desk"]);
  });

  it("selects a known agent without a notice", () => {
    assert.deepEqual(agentSelection(choices, "inspector"), { agent: "inspector", unknown: undefined });
    assert.deepEqual(agentSelection(choices, undefined), { agent: ALL_AGENTS, unknown: undefined });
  });

  it("names an unknown agent in the notice and shows all agents", () => {
    assert.deepEqual(agentSelection(choices, "ghost"), { agent: ALL_AGENTS, unknown: "ghost" });
  });
});
