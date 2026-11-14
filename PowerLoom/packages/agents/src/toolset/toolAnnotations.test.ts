import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ToolDefinition } from "@agenttools/runtime";
import { chatTools, fixRunTools, planningRunTools, webDocumentTools } from "./catalog/everyTool";

function unannotated(tools: ToolDefinition<any>[]): string[] {
  return tools.filter((tool) => !isAnnotated(tool)).map((tool) => tool.name);
}

function isAnnotated(tool: ToolDefinition<any>): boolean {
  const annotations = tool.annotations;

  return annotations !== undefined && annotations !== null && (annotations.readOnly !== undefined || annotations.destructive !== undefined);
}

describe("every agent tool says whether it changes something", () => {
  it("in a run with every integration and writer granted", async () => {
    const tools = await planningRunTools();

    assert.ok(tools.length > 100, `only ${tools.length} tools were built`);
    assert.deepEqual(unannotated(tools), []);
  });

  it("in a fix run, which has the fix writer and the DevHub and browser tools a demonstration run narrows", async () => {
    const tools = await fixRunTools();
    const names = tools.map((tool) => tool.name);

    for (const name of ["start_stack", "browser_click", "http_request", "write_fix_result"]) {
      assert.ok(names.includes(name), `${name} was not built`);
    }

    assert.deepEqual(unannotated(tools), []);
  });

  it("in the web document tools a run gets while its PBI has unread pages", () => {
    const tools = webDocumentTools();

    assert.deepEqual(tools.map((tool) => tool.name).sort(), ["fetch_document", "request_document", "save_document_notes"]);
    assert.deepEqual(unannotated(tools), []);
  });

  it("in a chat session with every integration granted", () => {
    const tools = chatTools();

    assert.ok(tools.length > 50, `only ${tools.length} tools were built`);
    assert.deepEqual(unannotated(tools), []);
  });
});
