import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { ToolDefinition } from "../../models/ToolDefinition";
import { CodexToolServer } from "./CodexToolServer";
import { codexTextRewriter } from "./codexToolNames";

test("requires its bearer token, lists only request tools and handles parallel calls", async () => {
  const server = await CodexToolServer.start([{
    name: "read_note", description: "Read", input: { path: z.string() },
    annotations: { readOnly: true }, handler: async ({ path }) => ({ text: "read_note " + path }),
  }], new AbortController().signal);
  const client = new Client({ name: "test", version: "1" });

  try {
    assert.equal((await fetch(server.url, { method: "POST" })).status, 401);
    await client.connect(new StreamableHTTPClientTransport(new URL(server.url), { requestInit: { headers: { Authorization: "Bearer " + server.token } } }));

    const tools = await client.listTools();
    const results = await Promise.all(["a", "b"].map((path) => client.callTool({ name: "read_note", arguments: { path } })));

    assert.deepEqual(tools.tools.map((tool) => tool.name), ["read_note"]);
    assert.equal(tools.tools[0].annotations?.readOnlyHint, true);
    assert.deepEqual(results[0].content, [{ type: "text", text: "read_note a" }]);
    assert.deepEqual(results[1].content, [{ type: "text", text: "read_note b" }]);
    assert.equal((await client.callTool({ name: "read_note", arguments: {} })).isError, true);
  } finally {
    await client.close();
    await server.close();
  }
});

test("returns handler failures as MCP tool errors", async () => {
  const server = await CodexToolServer.start([{ name: "fail", description: "", input: {}, handler: async () => { throw new Error("expected failure"); } }], new AbortController().signal);
  const client = new Client({ name: "test", version: "1" });

  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(server.url), { requestInit: { headers: { Authorization: "Bearer " + server.token } } }));

    const result = await client.callTool({ name: "fail", arguments: {} });

    assert.equal(result.isError, true);
    assert.deepEqual(result.content, [{ type: "text", text: "Error: expected failure" }]);
  } finally {
    await client.close();
    await server.close();
  }
});

// Problem report PR-01a236c5: a stored result read back through the bridge came with `read_doc` turned into its alias.
test("puts the run's vocabulary into tool descriptions only: results and errors reach the model as the tool returned them", async () => {
  const evidence = JSON.stringify({ source: "vault://synthetic/source/read_doc", claim: "read_doc returned the note", support: "/gsd-plan-phase ran after ref_read", custody: "read_doc@2026-12-02" });
  const tools: ToolDefinition<any>[] = [
    { name: "read_doc", description: "Run /gsd-plan-phase, then read_doc or ref_read", input: {}, handler: async () => ({ text: evidence }) },
    { name: "ref_read", description: "Reads a ref", input: {}, handler: async () => { throw new Error("read_doc refused vault://synthetic/source/read_doc"); } },
  ];
  const server = await CodexToolServer.start(tools, new AbortController().signal, codexTextRewriter(tools, true));
  const client = new Client({ name: "test", version: "1" });

  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(server.url), { requestInit: { headers: { Authorization: "Bearer " + server.token } } }));

    const listed = await client.listTools();
    const result = await client.callTool({ name: "read_doc", arguments: {} });
    const failure = await client.callTool({ name: "ref_read", arguments: {} });

    assert.equal(listed.tools.find((tool) => tool.name === "read_doc")?.description, "Run $gsd-plan-phase, then mcp__agent__read_doc or mcp__agent__ref_read");
    assert.deepEqual(result.content, [{ type: "text", text: evidence }]);
    assert.deepEqual(failure.content, [{ type: "text", text: "Error: read_doc refused vault://synthetic/source/read_doc" }]);
  } finally {
    await client.close();
    await server.close();
  }
});
