import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import { z } from "zod";
import { grantSource, offeredTools } from "./toolSources";

function tool(name: string, description: string, input: z.ZodRawShape = {}): ToolDefinition<any> {
  return { name, description, input, handler: async () => ({ text: "" }) } as unknown as ToolDefinition<any>;
}

describe("offeredTools", () => {
  it("lists each tool once with its first sentence, what gave it and its parameters", () => {
    const groups = [
      { source: "Every agent", tools: [tool("read_doc", "Read a vault note. It returns Markdown.", { path: z.string().describe("The note's path") })] },
      { source: "Read SQL (SQL Server)", tools: [tool("sql_query", "Run one query."), tool("read_doc", "Again.")] },
    ];

    assert.deepEqual(offeredTools(groups), [
      { name: "read_doc", summary: "Read a vault note.", source: "Every agent", parameters: [{ name: "path", type: "string", required: true, description: "The note's path" }] },
      { name: "sql_query", summary: "Run one query.", source: "Read SQL (SQL Server)", parameters: [] },
    ]);
  });
});

describe("offeredTools' annotations", () => {
  it("records what the definition says, and nothing when it says nothing", () => {
    const deletes = { ...tool("item_delete", "Delete an item."), annotations: { destructive: true } } as ToolDefinition<any>;
    const reads = { ...tool("read_doc", "Read a note."), annotations: { readOnly: true } } as ToolDefinition<any>;

    const offered = offeredTools([{ source: "Every agent", tools: [deletes, reads, tool("hand_off", "Hand on.")] }]);

    assert.deepEqual(offered.map((entry) => [entry.name, entry.annotations]), [["item_delete", { destructive: true }], ["read_doc", { readOnly: true }], ["hand_off", undefined]]);
    assert.equal("annotations" in offered[2]!, false);
  });
});

describe("grantSource", () => {
  it("names a grant as the Config page does, or by its key when the agent doesn't list it", () => {
    const agent = { integrationSpecs: [{ key: "readSql", label: "Read SQL (SQL Server)", description: "" }] } as unknown as AgentDefinition;

    assert.equal(grantSource(agent, "readSql"), "Read SQL (SQL Server)");
    assert.equal(grantSource(agent, "somethingNew"), "somethingNew");
  });
});
