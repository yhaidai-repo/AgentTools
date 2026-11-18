import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { FlowSummary } from "@/models/FlowSummary";
import { FlowList } from "./FlowList";
import { FlowViewSwitch } from "./FlowViewSwitch";

Object.assign(globalThis, { React });

const flow = (changes: Partial<FlowSummary> = {}): FlowSummary => ({ id: "FL-1", name: "Invoice check", description: "Checks each invoice", running: null, ...changes });
const html = (flows: FlowSummary[]) => renderToStaticMarkup(createElement(FlowList, { flows }));

describe("FlowList", () => {
  it("shows the name as a link to the flow on the canvas, and its purpose", () => {
    const shown = html([flow()]);

    assert.match(shown, /class="flow-row-name" href="\/\?view=canvas&amp;flow=FL-1">Invoice check</);
    assert.match(shown, /class="flow-row-purpose">Checks each invoice</);
  });

  it("shows nothing for a purpose that is empty", () => {
    assert.match(html([flow({ description: "" })]), /class="flow-row-purpose"><\/span>/);
  });

  it("shows what runs or waits now, linked to the execution, and nothing for an idle flow", () => {
    const running = { id: "FX-9", badge: { tone: "waits", label: "waits for you" } };

    assert.match(html([flow({ running })]), /href="\/executions\/FX-9"[^>]*>FX-9 waits for you</);
    assert.doesNotMatch(html([flow()]), /badge/);
  });

  it("says there are no flows yet", () => {
    assert.match(html([]), /No flows yet/);
  });
});

describe("FlowViewSwitch", () => {
  it("links to both views and marks the one shown", () => {
    const shown = renderToStaticMarkup(createElement(FlowViewSwitch, { view: "list" }));

    assert.match(shown, /class="active" href="\/\?view=list">List</);
    assert.match(shown, /href="\/\?view=canvas">Canvas</);
  });
});
