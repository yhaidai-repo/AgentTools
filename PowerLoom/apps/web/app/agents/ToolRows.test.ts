import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ToolCatalogRow } from "@/lib/toolUsage";
import { ToolRows } from "./ToolRows";

Object.assign(globalThis, { React });

const tool = (name: string, holders: string[], calls = 0) => ({ name, summary: "does it", source: "x", holders, calls, ok: calls, refused: 0, denied: 0, failed: 0, callers: [], parameters: null, annotations: null }) as unknown as ToolCatalogRow;
const render = (agent: string, tools: ToolCatalogRow[]) => renderToStaticMarkup(createElement(ToolRows, { sections: [{ title: null, tools }], owners: new Map(), connections: new Map(), palette: [], agent }));

describe("the Agents column of the Tools tab", () => {
  it("counts the agents that hold a tool while no agent is chosen", () => {
    assert.match(render("all", [tool("read_doc", ["a", "b"])]), /2 agents/);
  });

  it("says whether the chosen agent has the tool instead of counting every agent", () => {
    const html = render("better-research", [tool("read_doc", ["better-research", "b"]), tool("sql_query", ["b"], 3)]);

    assert.match(html, /✓ has it/);
    assert.doesNotMatch(html, /agents</);
    assert.match(html, /class="muted"[^>]*>–</);
  });
});
