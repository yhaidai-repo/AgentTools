import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { z } from "zod";
import type { ToolDefinition } from "../../models/ToolDefinition";
import { createToolServer, sdkToolNamer, withSdkToolNaming } from "./toSdkTools";

function toolNamed(name: string): ToolDefinition<any> {
  return { name, description: "", input: { ref: z.string() }, handler: async () => ({ text: "" }) } as unknown as ToolDefinition<any>;
}

describe("withSdkToolNaming", () => {
  it("tells the model the prefixed names of the prompt's tools", () => {
    const prompt = withSdkToolNaming("## Your tools\n- list_branches: Branches", [toolNamed("list_branches")]);

    assert.equal(prompt, "## Your tools\n- list_branches: Branches\n\nTools named in this prompt without a prefix are called as `mcp__agent__<name>`, e.g. `mcp__agent__list_branches`.");
  });

  it("leaves a run without tools as it is", () => {
    assert.equal(withSdkToolNaming("Answer.", []), "Answer.");
  });
});

// Run 2542 (2026-10-22) called `read_pbi` as its first message named it and got "No such tool available".
describe("sdkToolNamer", () => {
  const toSdkText = sdkToolNamer([toolNamed("read_pbi"), toolNamed("read_pbi_ref"), toolNamed("search")]);

  it("names every tool with an underscore as the model calls it", () => {
    const text = toSdkText('Read the refinement: read_pbi("PBI-1:refinement"), or read_pbi_ref for one ref.');

    assert.equal(text, 'Read the refinement: mcp__agent__read_pbi("PBI-1:refinement"), or mcp__agent__read_pbi_ref for one ref.');
  });

  it("leaves prefixed names, longer words and plain-word tool names as they are", () => {
    const text = "mcp__agent__read_pbi works; read_pbis, pre_read_pbi and read_pbi-like stay; search stays.";

    assert.equal(toSdkText(text), text);
  });

  it("changes nothing for a run whose tools have no underscore", () => {
    assert.equal(sdkToolNamer([toolNamed("search")])("call read_pbi"), "call read_pbi");
  });
});

// Problem report PR-01a236c5: a stored result read back through the tool server came with `read_doc` turned into its alias.
describe("createToolServer", () => {
  const evidence = JSON.stringify({ source: "vault://synthetic/source/read_doc", claim: "read_doc returned the note", support: "the call ref_read RUN-1 shows read_doc", custody: "read_doc@2026-12-02" });
  const tools = [
    { name: "read_doc", description: "Reads a doc", input: {}, handler: async () => ({ text: evidence }) },
    { name: "ref_read", description: "Reads a ref", input: {}, handler: async () => { throw new Error("read_doc refused vault://synthetic/source/read_doc"); } },
  ] as unknown as ToolDefinition<any>[];

  async function connected(): Promise<Client> {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test", version: "1" });

    await (await createToolServer(tools)).instance.connect(serverTransport);
    await client.connect(clientTransport);

    return client;
  }

  it("hands the model a tool's result and error as the tool returned them, literal tool names included", async () => {
    const client = await connected();

    try {
      const result = await client.callTool({ name: "read_doc", arguments: {} });
      const failure = await client.callTool({ name: "ref_read", arguments: {} });

      assert.deepEqual(result.content, [{ type: "text", text: evidence }]);
      assert.deepEqual(failure.content, [{ type: "text", text: "Error: read_doc refused vault://synthetic/source/read_doc" }]);
    } finally {
      await client.close();
    }
  });
});
