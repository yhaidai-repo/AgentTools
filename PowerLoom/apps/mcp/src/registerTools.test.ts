import assert from "node:assert/strict";
import { it } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { defineTool, type ToolResult } from "@agenttools/runtime";
import { z } from "zod";
import { registerTools } from "./registerTools";

const BASES = { web: "http://web.test", flow: "http://flow.test" };

async function callTool(result: ToolResult, input: Record<string, unknown> = {}) {
  const server = new McpServer({ name: "links-test", version: "1" });
  const tool = defineTool({ name: "probe", description: "returns a fixed result", input: { vault: z.string().optional() }, handler: async () => result });

  registerTools(server, [tool], { vault: "session-vault", bases: BASES });

  const client = new Client({ name: "links-client", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await server.connect(serverTransport);
  await client.connect(clientTransport);

  const answer = await client.callTool({ name: "probe", arguments: input });

  await client.close();
  await server.close();

  return (answer.content as { type: string; text?: string }[]).map((item) => item.text);
}

it("adds a second block with the pages of the ids a result names, in the session's vault", async () => {
  const content = await callTool({ text: JSON.stringify({ prId: 12, message: "added" }) });

  assert.equal(content.length, 2);
  assert.equal(content[1], "PowerLoom pages:\n- Review of PR 12: http://web.test/reviews/12?vault=session-vault");
});

it("uses the vault the call named", async () => {
  const content = await callTool({ text: "RUN-5 finished" }, { vault: "other" });

  assert.equal(content[1], "PowerLoom pages:\n- RUN-5: http://web.test/agents/runs/5?vault=other");
});

it("adds nothing to a result without ids", async () => {
  assert.equal((await callTool({ text: "Done." })).length, 1);
});

it("adds nothing to an error result", async () => {
  assert.equal((await callTool({ text: "RUN-5 failed", isError: true })).length, 1);
});
